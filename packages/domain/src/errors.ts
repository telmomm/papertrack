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
    /** First error per top-level field, for showing next to form inputs. */
    readonly fieldErrors: Readonly<Record<string, string>> = {},
  ) {
    super(issues.length > 0 ? `${message}: ${issues.join('; ')}` : message);
  }

  static fromZod(message: string, error: ZodError): DomainValidationError {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const field = issue.path[0];
      if (typeof field === 'string' && !(field in fieldErrors)) {
        fieldErrors[field] = issue.message;
      }
    }
    return new DomainValidationError(
      message,
      error.issues.map((issue) =>
        issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
      ),
      fieldErrors,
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
