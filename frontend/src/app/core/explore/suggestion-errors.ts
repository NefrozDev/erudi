import { httpStatus } from '../api/api-errors';

const SUGGESTION_ERRORS: Readonly<Record<number, string>> = {
  400: 'study.suggest.unchanged',
  404: 'study.suggest.gone',
  409: 'study.suggest.limit',
};

/** The translation key telling why `ExploreApi.suggest` failed. */
export function suggestionError(error: unknown): string {
  return SUGGESTION_ERRORS[httpStatus(error) ?? 0] ?? 'common.saveError';
}
