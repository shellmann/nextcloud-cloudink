<?php

declare(strict_types=1);

namespace OCA\Cloudink\AppInfo;

use OCA\Cloudink\Listener\NodeDeletedListener;
use OCA\Cloudink\Listener\UserDeletedListener;
use OCA\Cloudink\Notification\Notifier;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\Files\Events\Node\BeforeNodeDeletedEvent;
use OCP\User\Events\UserDeletedEvent;

class Application extends App implements IBootstrap {
	public const APP_ID = 'cloudink';

	public function __construct() {
		parent::__construct(self::APP_ID);
	}

	public function register(IRegistrationContext $context): void {
		$context->registerNotifierService(Notifier::class);
		// Remove a user's entries when the Nextcloud user is deleted
		$context->registerEventListener(UserDeletedEvent::class, UserDeletedListener::class);
		// A deleted voice note must not come back with a repeated upload
		$context->registerEventListener(BeforeNodeDeletedEvent::class, NodeDeletedListener::class);
	}

	public function boot(IBootContext $context): void {
	}
}
