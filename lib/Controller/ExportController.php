<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Export\MarkdownFile;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\SettingsService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\ITempManager;
use OCP\IUserSession;

class ExportController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private EntryService $service,
		private ITempManager $tempManager,
		private SettingsService $settings,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	/** All entries, for printing */
	#[NoAdminRequired]
	public function index(): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		return new JSONResponse($this->service->all($this->userId));
	}

	/**
	 * A ZIP with one Markdown file per day, and the user's activities and
	 * writing prompts in settings.json. A plain download link cannot send
	 * the CSRF token; the request only reads the user's own entries.
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function zip(): DataDownloadResponse|JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		$file = $this->tempManager->getTemporaryFile('.zip');
		$zip = new \ZipArchive();
		if ($zip->open($file, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
			return new JSONResponse(['error' => 'Could not create the file'], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
		$entries = $this->service->all($this->userId);
		foreach ($entries as $entry) {
			$zip->addFromString(
				MarkdownFile::path($entry->getEntryDate()),
				MarkdownFile::content(
					$entry->getEntryDate(),
					$entry->getMood(),
					$entry->getMoodWord(),
					$entry->getContent(),
					$entry->activityList(),
					$entry->placeData(),
					$entry->weatherData(),
					$entry->promptList(),
				),
			);
		}
		if ($entries === []) {
			// ZipArchive writes no file at all for an empty archive
			$zip->addFromString('README.txt', "No entries yet.\n");
		}
		$settings = $this->settings->get($this->userId);
		$zip->addFromString('settings.json', (string)json_encode(
			[
				'activities' => $settings['activities'],
				'templates' => $settings['templates'],
				'dailyQuestions' => $settings['dailyQuestions'],
			],
			JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES,
		));
		$zip->close();
		return new DataDownloadResponse(
			(string)file_get_contents($file),
			'cloudink-' . date('Y-m-d') . '.zip',
			'application/zip',
		);
	}
}
