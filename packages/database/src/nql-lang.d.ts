// The pinned @tryghost/nql-lang parser is CommonJS and ships without types.
declare module "@tryghost/nql-lang" {
  type Scalar = string | number | null | boolean;
  type Predicate = Scalar | Record<string, Scalar | Scalar[] | RegExp>;
  type Expression = Record<string, Predicate | Expression[]>;
  export function parse(filter: string): Expression;
}
