<?php

declare(strict_types=1);

namespace OCA\Cloudink\Controller;

use OCA\Cloudink\AppInfo\Application;
use OCA\Cloudink\Service\ProtectionService;
use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IConfig;
use OCP\IRequest;

class PrivacyController extends Controller {

	public function __construct(
		IRequest $request,
		private ProtectionService $protection,
		private IConfig $config,
		private IAppManager $apps,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	/** For signed-in users only, as every route without PublicPage */
	#[NoAdminRequired]
	public function index(): JSONResponse {
		return new JSONResponse($this->protection->state() + [
			// The editor of Nextcloud Text has them, unless the server is set not to
			'linkPreviews' => $this->apps->isEnabledForUser('text')
				&& $this->config->getSystemValueBool('reference_opengraph', true),
		]);
	}
}
