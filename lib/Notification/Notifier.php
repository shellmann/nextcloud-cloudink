<?php

declare(strict_types=1);

namespace OCA\Cloudink\Notification;

use OCA\Cloudink\AppInfo\Application;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;
use OCP\Notification\UnknownNotificationException;

class Notifier implements INotifier {
	public function __construct(
		private IFactory $l10nFactory,
		private IURLGenerator $url,
	) {
	}

	public function getID(): string {
		return Application::APP_ID;
	}

	public function getName(): string {
		return 'Cloudink';
	}

	public function prepare(INotification $notification, string $languageCode): INotification {
		if ($notification->getApp() !== Application::APP_ID || $notification->getSubject() !== 'reminder') {
			throw new UnknownNotificationException();
		}
		$l = $this->l10nFactory->get(Application::APP_ID, $languageCode);
		// No entry content here: notifications may also go to phones and mail
		return $notification
			->setParsedSubject($l->t('A few lines for today?'))
			->setParsedMessage($l->t('Your Cloudink entry is waiting for you.'))
			->setLink($this->url->linkToRouteAbsolute(Application::APP_ID . '.page.index'))
			->setIcon($this->url->getAbsoluteURL($this->url->imagePath(Application::APP_ID, 'app-dark.svg')));
	}
}
