<?php

declare(strict_types=1);

namespace OCA\Cloudink\Photos\Search;

use OCP\Files\Search\ISearchComparison;

class Comparison extends Operator implements ISearchComparison {
	/** @param string $extra empty for a column of the file cache, else where the field lies */
	public function __construct(
		private string $type,
		private string $field,
		private string|int $value,
		private string $extra = '',
	) {
	}

	#[\Override]
	public function __toString(): string {
		return $this->extra . ':' . $this->field . ' ' . $this->type . ' ' . json_encode($this->value);
	}

	#[\Override]
	public function getType(): string {
		return $this->type;
	}

	#[\Override]
	public function getField(): string {
		return $this->field;
	}

	#[\Override]
	public function getExtra(): string {
		return $this->extra;
	}

	#[\Override]
	public function getValue(): string|int|bool|\DateTime|array {
		return $this->value;
	}
}
