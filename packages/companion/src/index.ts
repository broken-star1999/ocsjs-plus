import { startBridge } from './bridge';
import { createJobs } from './jobs';
import { mountPanel } from './panel';
import { readSecret } from './settings';

const jobs = createJobs();
startBridge(readSecret, jobs.answer);
if (window === window.top) {
	if (document.readyState === 'loading')
		document.addEventListener('DOMContentLoaded', () => mountPanel(jobs), { once: true });
	else mountPanel(jobs);
}
