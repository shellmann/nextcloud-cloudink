<?php

declare(strict_types=1);

namespace OCA\Cloudink\Service;

/** The PIN is not the right one, or has to wait after too many attempts */
class WrongPinException extends \Exception {

	/**
	 * @param int $wait seconds until the next attempt counts, 0 for at once
	 * @param int $left attempts before the next wait
	 */
	public function __construct(
		public readonly int $wait,
		public readonly int $left,
	) {
		parent::__construct('wrong PIN');
	}
}
