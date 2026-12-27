import { cssvar } from '../utils/css-var';
import { resolveTokenAlias } from '../utils/token-alias';
import Token from './token';

export const getTokenValue = (name: string) =>
  Object.prototype.hasOwnProperty.call(Token, name) ? Token[name as keyof typeof Token] : undefined;

export function toVariables<T extends object>(
  tokens: T,
  lookup: (name: string) => string | undefined,
): T {
  const variables = {} as T;
  const size = lookup('Size');

  Object.keys(tokens).forEach((key) => {
    const token = tokens[key as keyof T] as string;
    const value = resolveTokenAlias(lookup(token) || token, lookup);
    variables[key as keyof T] = cssvar(token, value, key, size) as T[keyof T];
  });

  return variables;
}
