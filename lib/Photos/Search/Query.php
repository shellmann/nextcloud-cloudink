<?php

declare(strict_types=1);

namespace OCA\Cloudink\Photos\Search;

use OCP\Files\Search\ISearchOperator;
use OCP\Files\Search\ISearchQuery;
use OCP\IUser;

/** The first matches in a folder, in no particular order */
class Query implements ISearchQuery {
	public function __construct(
		private ISearchOperator $operation,
		private int $limit,
		private IUser $user,
	) {
	}

	#[\Override]
	public function getSearchOperation() {
		return $this->operation;
	}

	#[\Override]
	public function getLimit() {
		return $this->limit;
	}

	#[\Override]
	public function getOffset() {
		return 0;
	}

	#[\Override]
	public function getOrder() {
		return [];
	}

	#[\Override]
	public function getUser() {
		return $this->user;
	}

	#[\Override]
	public function limitToHome(): bool {
		return false;
	}

	#[\Override]
	public function getSelectFields(): array {
		return [];
	}
}
