import { bundleWorkflowCode } from '@temporalio/worker';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/** Packs the workflow code at build time, so the server doesn't spend memory on it at every start. */
const { code } = await bundleWorkflowCode({ workflowsPath: fileURLToPath(new URL('./workflows.js', import.meta.url)) });
await writeFile(new URL('./workflow-bundle.js', import.meta.url), code);
