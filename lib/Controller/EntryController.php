<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Db\Entry;
use OCA\Cloudink\Service\ConflictException;
use OCA\Cloudink\Service\EntryService;
use OCA\Cloudink\Service\InvalidInputException;
use OCA\Cloudink\Service\ReminderService;
use OCA\Cloudink\Service\SettingsService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;

class EntryController extends Controller {
	private ?string $userId;

	public function __construct(
		IRequest $request,
		IUserSession $userSession,
		private EntryService $service,
		private ReminderService $reminders,
		private SettingsService $settings,
	) {
		parent::__construct(Application::APP_ID, $request);
		$this->userId = $userSession->getUser()?->getUID();
	}

	#[NoAdminRequired]
	public function index(string $from = '', string $to = ''): JSONResponse {
		return $this->run(fn (string $uid) => array_map(
			static fn (Entry $e) => $e->toSummary(),
			$this->service->range($uid, $from, $to),
		));
	}

	#[NoAdminRequired]
	public function show(string $date): JSONResponse {
		return $this->run(fn (string $uid) => ['entry' => $this->service->get($uid, $date)]);
	}

	#[NoAdminRequired]
	public function update(
		string $date,
		?string $content = null,
		mixed $mood = null,
		?string $moodWord = null,
		?string $base = null,
		?array $activities = null,
		?array $place = null,
		?array $prompts = null,
	): JSONResponse {
		return $this->run(function (string $uid) use ($date, $content, $mood, $moodWord, $base, $activities, $place, $prompts) {
			if ($mood !== null && $mood !== '' && !is_numeric($mood)) {
				throw new InvalidInputException('mood must be a number');
			}
			$moodValue = ($mood === null || $mood === '') ? null : (int)$mood;
			$entry = $this->service->save($uid, $date, $content, $moodValue, $moodWord, $base, $activities, $place, $prompts);
			if ($entry !== null) {
				// Only the reminder for this day: writing about another day
				// leaves today's in place
				$this->reminders->dismiss($uid, $date);
			}
			return ['entry' => $entry];
		});
	}

	#[NoAdminRequired]
	public function destroy(string $date): JSONResponse {
		return $this->run(function (string $uid) use ($date) {
			$this->service->delete($uid, $date);
			return ['entry' => null];
		});
	}

	#[NoAdminRequired]
	public function onThisDay(string $date): JSONResponse {
		return $this->run(fn (string $uid) => array_map(
			static fn (Entry $e) => $e->toSummary(280),
			$this->service->onThisDay($uid, $date),
		));
	}

	// POST so the searched words do not show up in the web server's access log
	#[NoAdminRequired]
	public function search(string $query = ''): JSONResponse {
		return $this->run(function (string $uid) use ($query) {
			$found = $this->service->search($uid, $query);
			return [
				'words' => $found['words'],
				'results' => array_map(static fn (Entry $e) => $e->toHit($found['words']), $found['entries']),
				'more' => $found['more'],
			];
		});
	}

	#[NoAdminRequired]
	public function moods(): JSONResponse {
		return $this->run(fn (string $uid) => $this->service->moods($uid));
	}

	/** All years of the chosen day of the year, with their full text */
	#[NoAdminRequired]
	public function anniversary(): JSONResponse {
		return $this->run(fn (string $uid) => $this->service->onMonthDay($uid, $this->settings->get($uid)['anniversary']));
	}

	#[NoAdminRequired]
	public function summary(string $today = ''): JSONResponse {
		return $this->run(fn (string $uid) => $this->service->summary($uid, $today));
	}

	private function run(callable $fn): JSONResponse {
		if ($this->userId === null) {
			return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
		}
		try {
			return new JSONResponse($fn($this->userId));
		} catch (InvalidInputException $e) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (ConflictException $e) {
			return new JSONResponse(['error' => $e->getMessage(), 'entry' => $e->current], Http::STATUS_CONFLICT);
		}
	}
}
