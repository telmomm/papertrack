import type { ZodError } from 'zod';

/** Base class for errors raised by domain rules. */
export class DomainError extends Error {
  override name = 'DomainError';
}

/** Input did not satisfy the domain schema. `issues` lists every problem found. */
export class DomainValidationError extends DomainError {
  override name = 'DomainValidationError';

  constructor(
    message: string,
    readonly issues: readonly string[],
  ) {
    super(issues.length > 0 ? `${message}: ${issues.join('; ')}` : message);
  }

  static fromZod(message: string, error: ZodError): DomainValidationError {
    return new DomainValidationError(
      message,
      error.issues.map((issue) =>
        issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
      ),
    );
  }
}

/** A referenced entity does not exist. */
export class EntityNotFoundError extends DomainError {
  override name = 'EntityNotFoundError';

  constructor(
    readonly entity: string,
    readonly id: string,
  ) {
    super(`${entity} not found: ${id}`);
  }
}
