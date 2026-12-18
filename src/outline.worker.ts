import { headings } from './links'

self.onmessage = ({ data }) => {
  self.postMessage({ revision: data.revision, items: headings(data.body) })
}
