// client/turnWorker.js — module worker: resolves turns off the page's thread (client/precompute.js) and plays the Debate Screen's forecast.
import { handleJob, makeDeps } from './turnJob.js'
import { handleForecast } from './packageForecast.js'
const deps = makeDeps()
self.onmessage = e => (e.data.job.forecast ? handleForecast : handleJob)(e.data, m => self.postMessage(m), deps)
