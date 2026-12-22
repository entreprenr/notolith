import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, type TestContext } from 'vitest'
import { parse } from 'yaml'

it('keeps signing in the tag environment and separates local from native packaging', () => {
  const { jobs, concurrency } = parse(readFileSync('.github/workflows/desktop.yml', 'utf8'))
  expect(jobs.plan.if).toContain('refs/tags/v')
  expect(jobs.package.if).toContain('!needs.plan.outputs.digest')
  expect(jobs.verify.if).toContain("needs.plan.outputs.verified != 'true'")
  expect(jobs.draft.environment).toBe('release')
  expect(jobs.draft.needs).toEqual(['plan', 'verify', 'package'])
  expect(jobs.draft.if).toContain("needs.plan.result == 'success'")
  expect(concurrency['cancel-in-progress']).toContain("github.ref_type == 'branch'")
  for (const [name, job] of Object.entries(jobs)) {
    if (name !== 'draft') expect(JSON.stringify(job)).not.toContain('TAURI_SIGNING_PRIVATE_KEY')
  }
  const commands = jobs.draft.steps.map((step: { run?: string }) => step.run).join('\n')
  expect(commands).not.toContain('client-assets.mjs')
  expect(commands).toMatch(/release_assets.py download[^]*signer sign[^]*updater-manifest.py/)
  expect(commands).toContain('gh release upload "$GITHUB_REF_NAME" packages/*.sig packages/latest.json')
  expect(commands).toMatch(
    /gh release create[^]*--notes-file docs\/release-notes\.md packages\/\*[^]*check-upload/,
  )
})

it('exposes local verification, the default hybrid release and the native fallback', () => {
  const action = (name: string) => readFileSync(`.run/${name}.run.xml`, 'utf8')
  expect(action('Verify')).toContain('/scripts/verify.sh')
  expect(action('Release all')).toContain('/scripts/release.sh')
  expect(action('Release all')).not.toContain('value="github"')
  expect(action('Release via GitHub')).toContain('name="SCRIPT_OPTIONS" value="github"')
})

const linuxTest = it.skipIf(process.platform !== 'linux')

function releaseProject({ onTestFinished }: TestContext) {
  const project = mkdtempSync(join(tmpdir(), 'Notolith release '))
  onTestFinished(() => rmSync(project, { recursive: true, force: true }))
  mkdirSync(join(project, 'src-tauri/target'), { recursive: true })
  cpSync('scripts', join(project, 'scripts'), { recursive: true })
  writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "2.3.4"\n')
  const tool = (name: string, body: string) => {
    writeFileSync(join(project, name), '#!/bin/bash\nset -eu\n' + body, { mode: 0o755 })
  }
  tool(
    'git',
    `echo "git $*" >> calls
case "$1" in
  rev-parse) echo commit ;;
  status) if [[ $SCENARIO == dirty ]]; then echo modified; fi ;;
  ls-remote) if [[ $SCENARIO == tagged ]]; then echo existing; fi ;;
  tag|push) ;;
  *) exit 1 ;;
esac`,
  )
  tool(
    'gh',
    `echo "gh $*" >> calls
case "$*" in
  *releases*) if [[ $SCENARIO == duplicate ]]; then echo v2.3.4; fi ;;
  *commits/main*) echo commit ;;
  *desktop.yml/runs*) echo 100 ;;
  *desktop.yml*) echo active ;;
  "run watch"*) [[ $SCENARIO != failure && $SCENARIO != capacity || -f retried ]] ;;
  *100/jobs*) echo 88 ;;
  *annotations*) if [[ $SCENARIO == capacity ]]; then echo "The job was not acquired by Runner of type hosted"; fi ;;
  *run_attempt*) if [[ -f retried ]]; then echo 2; else echo 1; fi ;;
  "run rerun --job 88") touch retried ;;
  "release create"*|"release edit"*) ;;
  *) exit 1 ;;
esac`,
  )
  tool('sleep', 'exit 0')
  tool('scripts/verify.sh', 'echo "verify $*" >> calls; [[ $SCENARIO != tests ]]')
  tool('scripts/installers.sh', 'echo "build $*" >> calls')
  writeFileSync(
    join(project, 'scripts/release_assets.py'),
    `import os, sys
with open('calls', 'a') as log:
    print(*sys.argv[1:], file=log)
if sys.argv[1] == 'stage':
    print('a' * 64)
elif os.environ['SCENARIO'] == 'incomplete':
    sys.exit('Incomplete draft')
`,
  )
  const run = (scenario: string, ...args: string[]) =>
    execFileSync('bash', ['scripts/release.sh', ...args], {
      cwd: project,
      env: { ...process.env, PATH: project + ':' + process.env.PATH, SCENARIO: scenario },
      stdio: 'pipe',
    })
  return { run, calls: () => readFileSync(join(project, 'calls'), 'utf8') }
}

linuxTest('Release all verifies, builds and uploads before publishing the checked draft', (context) => {
  const { run, calls } = releaseProject(context)
  run('success')
  expect(calls()).toMatch(
    /verify release\nbuild release\nstage [^]*git tag -a v2.3.4 commit -m Notolith local packages sha256:a{64}/,
  )
  expect(calls()).toMatch(
    /git push [^]*gh release create v2.3.4 --verify-tag --draft[^]*run watch 100[^]*check-draft a{64}\ngh release edit v2.3.4 --draft=false --latest/,
  )
})

linuxTest('a dry run stops after staging without accessing GitHub or Git', (context) => {
  const { run, calls } = releaseProject(context)
  run('success', '--dry-run')
  expect(calls()).toMatch(/^verify release\nbuild release\nstage [^\n]+\n$/)
})

linuxTest('the native fallback retries a hosted runner allocation failure once', (context) => {
  const { run, calls } = releaseProject(context)
  run('capacity', 'github')
  expect(calls()).toContain('commit:refs/tags/v2.3.4')
  expect(calls()).not.toMatch(/verify release|build release|release create|git tag/)
  expect(calls().match(/run rerun --job 88/g)).toHaveLength(1)
  expect(calls().match(/run watch 100/g)).toHaveLength(2)
  expect(calls()).toContain('gh release edit')
})

for (const scenario of ['duplicate', 'tagged', 'dirty', 'tests', 'failure', 'incomplete']) {
  linuxTest(`Release all stops on ${scenario}`, (context) => {
    const { run, calls } = releaseProject(context)
    expect(() => run(scenario)).toThrow()
    expect(calls()).not.toMatch(/release edit|run rerun/)
    if (scenario !== 'failure' && scenario !== 'incomplete') expect(calls()).not.toContain('git push')
  })
}

linuxTest(
  'the tag chooses the local digest or full native build at the matching commit',
  ({ onTestFinished }) => {
    const project = mkdtempSync(join(tmpdir(), 'Notolith tag '))
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    const output = join(project, 'output')
    const env = {
      ...process.env,
      PATH: project + ':' + process.env.PATH,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GITHUB_REF: 'refs/tags/v2.3.4',
      GITHUB_REPOSITORY: 'example/project',
      GITHUB_OUTPUT: output,
    }
    mkdirSync(join(project, 'src-tauri'))
    writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "2.3.4"\n')
    writeFileSync(
      join(project, 'gh'),
      `#!/bin/bash
case "$*" in
  *commits/main*) git rev-parse HEAD ;;
  *event=workflow_dispatch*branch=main*head_sha="$(git rev-parse HEAD)"*status=success*) echo verified=true ;;
  *) exit 1 ;;
esac`,
      { mode: 0o755 },
    )
    const git = (...args: string[]) => execFileSync('git', args, { cwd: project, env, stdio: 'pipe' })
    const plan = () => {
      writeFileSync(output, '')
      execFileSync('bash', [join(process.cwd(), 'scripts/release-plan.sh')], {
        cwd: project,
        env,
        stdio: 'pipe',
      })
      return readFileSync(output, 'utf8').trim()
    }
    git('init', '--object-format=sha256', '-b', 'main')
    git('config', 'user.name', 'Release test')
    git('config', 'user.email', 'test@example.org')
    git('commit', '--allow-empty', '-m', 'Test')
    git('remote', 'add', 'origin', '.')
    git('tag', 'v2.3.4')
    expect(plan()).toBe('verified=true')
    const digest = 'f'.repeat(64)
    git('tag', '-f', '-a', 'v2.3.4', '-m', 'Notolith local packages sha256:' + digest)
    expect(plan()).toBe('digest=' + digest)
    git('tag', '-f', '-a', 'v2.3.4', '-m', 'Notolith local packages sha256:bad')
    expect(plan).toThrow()
    env.GITHUB_REF = 'refs/tags/v2.3.5'
    expect(plan).toThrow('Expected tag v2.3.4')
  },
)

linuxTest(
  'draft checks reject tampering, extra assets, missing signatures and published releases',
  ({ onTestFinished }) => {
    const project = mkdtempSync(join(tmpdir(), 'Notolith draft '))
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    const env = { ...process.env, GH_REPO: 'example/project', PATH: project + ':' + process.env.PATH }
    mkdirSync(join(project, 'src-tauri'))
    mkdirSync(join(project, 'packages'))
    writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "2.3.4"\n')
    cpSync('scripts/release_assets.py', join(project, 'release_assets.py'))
    writeFileSync(join(project, 'gh'), '#!/bin/bash\ntest "$1" = api && cat draft.json\n', {
      mode: 0o755,
    })
    const python = (...args: string[]) =>
      execFileSync('python3', ['-B', ...args], {
        cwd: project,
        env,
        stdio: 'pipe',
        encoding: 'utf8',
      }).trim()
    const digest = python(
      '-c',
      `import release_assets as assets
import json
from pathlib import Path
for filename in assets.signed_files:
    Path("packages", filename).write_text(filename)
hashes = assets.checksums(Path("packages"), assets.signed_files)
files = [dict(name=name, digest=digest, size=len(name), state="uploaded") for name, digest in hashes.items()]
Path("draft.json").write_text(json.dumps(dict(draft=True, prerelease=False, assets=files)))
print(assets.package_digest(hashes))`,
    )
    const draft = JSON.parse(readFileSync(join(project, 'draft.json'), 'utf8'))
    const check = (release: object) => {
      writeFileSync(join(project, 'draft.json'), JSON.stringify(release))
      python('release_assets.py', 'check-draft', digest)
    }
    check(draft)
    python('release_assets.py', 'check-upload')
    writeFileSync(join(project, 'packages/latest.json'), 'different')
    expect(() => python('release_assets.py', 'check-upload')).toThrow('Uploaded files differ')
    expect(() => python('release_assets.py', 'download', '0'.repeat(64))).toThrow(
      'differs from the tagged packages',
    )
    expect(() => check({ ...draft, draft: false })).toThrow('unpublished')
    expect(() => check({ ...draft, assets: [...draft.assets, { name: 'vibe.zip' }] })).toThrow(
      'Unexpected',
    )
    expect(() =>
      check({
        ...draft,
        assets: draft.assets.filter((asset: { name: string }) => !asset.name.endsWith('.sig')),
      }),
    ).toThrow('Incomplete')
  },
)
