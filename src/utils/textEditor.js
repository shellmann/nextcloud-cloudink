const POLL_MS = 50
const TIMEOUT_MS = 4000

/**
 * Nextcloud Text registers its editor on window.OCA.Text with its own script,
 * which may run after ours.
 *
 * @return {Promise<object|null>} null when Text is not installed or too old
 */
export async function waitForTextEditor() {
	// Without the Text app the server does not add its script at all
	if (!document.querySelector('script[src*="/text/js/text-editor"]') && !window.OCA?.Text) {
		return null
	}
	for (let waited = 0; waited < TIMEOUT_MS; waited += POLL_MS) {
		if (window.OCA?.Text?.createMarkdownContentEditor) {
			return window.OCA.Text
		}
		await new Promise((resolve) => setTimeout(resolve, POLL_MS))
	}
	return null
}
