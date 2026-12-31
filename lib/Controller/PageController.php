<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\LockService;
use OCA\Cloudink\Service\ServiceAddresses;
use OCA\Cloudink\Service\SettingsService;
use OCA\Cloudink\Service\TourService;
use OCA\Cloudink\Service\WhatsNewService;
use OCA\Text\Event\LoadEditor;
use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\FeaturePolicy;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Util;

class PageController extends Controller {

	public function __construct(
		IRequest $request,
		private IEventDispatcher $eventDispatcher,
		private IInitialState $initialState,
		private IUserSession $userSession,
		private SettingsService $settings,
		private ServiceAddresses $addresses,
		private LockService $lock,
		private TourService $tour,
		private IAppManager $appManager,
		private WhatsNewService $whatsNew,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function index(): TemplateResponse {
		// The editor of the Text app, when it is installed
		if (class_exists(LoadEditor::class)) {
			$this->eventDispatcher->dispatchTyped(new LoadEditor());
		}
		$user = $this->userSession->getUser();
		$settings = $user === null ? [] : $this->settings->get($user->getUID());
		if ($user !== null) {
			$this->initialState->provideInitialState('settings', $settings);
			$this->initialState->provideInitialState('services', $this->addresses->forPage());
			// Known from the start, so that a locked page never shows anything first
			$this->initialState->provideInitialState('lock', $this->lock->state($user->getUID()));
			$this->initialState->provideInitialState('tour', $this->tour->isDue($user->getUID()));
			$this->initialState->provideInitialState('version', $this->appManager->getAppVersion(Application::APP_ID));
			$this->initialState->provideInitialState('whatsNew', $this->whatsNew->state($user->getUID()));
		}
		Util::addTranslations(Application::APP_ID);
		Util::addScript(Application::APP_ID, 'nextcloud-cloudink-main');
		$response = new TemplateResponse(Application::APP_ID, 'index');
		// Nextcloud forbids microphone and location unless an app asks for them;
		// the browser still asks the user
		$features = new FeaturePolicy();
		$features->addAllowedMicrophoneDomain("'self'");
		$features->addAllowedGeoLocationDomain("'self'");
		$response->setFeaturePolicy($features);
		// Allowed, not requested: the browser only asks the map service once a map
		// is shown, and that needs the map to be switched on. Allowing it here
		// lets somebody switch it on while writing, without loading the page anew.
		$policy = new ContentSecurityPolicy();
		$tiles = $this->addresses->tiles();
		if ($tiles !== null) {
			$policy->addAllowedImageDomain(ServiceAddresses::origin($tiles));
		}
		$response->setContentSecurityPolicy($policy);
		return $response;
	}
}
