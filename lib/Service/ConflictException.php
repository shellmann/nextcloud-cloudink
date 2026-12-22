<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

use OCA\Cloudink\Db\Entry;

/** The entry was changed since the client last saw it */
class ConflictException extends \Exception {
	public function __construct(
		public readonly ?Entry $current,
	) {
		parent::__construct('conflict');
	}
}
