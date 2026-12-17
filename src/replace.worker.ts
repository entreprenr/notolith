import { scan } from './matches'
self.onmessage = (event) => {
  try {
    self.postMessage(scan(event.data))
  } catch (error) {
    self.postMessage(
      error instanceof SyntaxError ? 'Invalid regular expression.' : String((error as Error).message),
    )
  }
}
