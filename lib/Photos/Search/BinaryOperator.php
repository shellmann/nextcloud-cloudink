<?php

declare(strict_types=1);

namespace OCA\Cloudink\Photos\Search;

use OCP\Files\Search\ISearchBinaryOperator;
use OCP\Files\Search\ISearchOperator;

class BinaryOperator extends Operator implements ISearchBinaryOperator {
	/** @param Operator[] $arguments */
	public function __construct(
		private string $type,
		private array $arguments,
	) {
	}

	#[\Override]
	public function __toString(): string {
		return $this->type . '(' . implode(', ', $this->arguments) . ')';
	}

	#[\Override]
	public function getType() {
		return $this->type;
	}

	#[\Override]
	public function getArguments() {
		return $this->arguments;
	}
}
