<?php

declare(strict_types=1);

namespace OCA\Cloudink\Photos\Search;

use OCP\Files\Search\ISearchOperator;

/**
 * A part of a file search. Nextcloud offers the interfaces of its search, but
 * no public way to create the parts, so the app brings its own. The hints are
 * set and read by Nextcloud.
 *
 * Nextcloud also compares parts by their text while it simplifies a search,
 * which the interfaces do not say: different conditions need different texts.
 */
abstract class Operator implements ISearchOperator, \Stringable {
	/** @var array<string, mixed> */
	private array $hints = [];

	#[\Override]
	public function getQueryHint(string $name, $default) {
		return $this->hints[$name] ?? $default;
	}

	#[\Override]
	public function setQueryHint(string $name, $value): void {
		$this->hints[$name] = $value;
	}
}
