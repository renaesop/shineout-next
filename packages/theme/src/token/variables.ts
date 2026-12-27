import { cssvar } from '../utils/css-var';
import { resolveTokenAlias } from '../utils/token-alias';
import Token from './token';

export const getTokenValue = (name: string) =>
  Object.prototype.hasOwnProperty.call(Token, name) ? Token[name as keyof typeof Token] : undefined;

type Lookup = (name: string) => string | undefined;

// Build CSS variables directly in declaration order. Only consumers of the
// raw component aliases need the separate merged ComponentTokenMap.
export function createVariables<T extends object>(
  base: object,
  groups: Partial<T>[],
  lookup: Lookup = getTokenValue,
): T {
  const variables = { ...base } as T;
  const size = lookup('Size');
  groups.forEach((tokens) => {
    Object.keys(tokens).forEach((key) => {
      const token = tokens[key as keyof T] as string;
      const value = resolveTokenAlias(lookup(token) || token, lookup);
      variables[key as keyof T] = cssvar(token, value, key, size) as T[keyof T];
    });
  });

  return variables;
}

export function toVariables<T extends object>(tokens: T, lookup: Lookup): T {
  return createVariables<T>({}, [tokens], lookup);
}
