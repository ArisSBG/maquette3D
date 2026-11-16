import { describe, expect, it } from "vitest";
import { formatFcfa } from "@/lib/money";

const NBSP = " ";

describe("formatFcfa", () => {
  it("formate sans décimales avec séparateur de milliers", () => {
    expect(formatFcfa(12500)).toBe(`12${NBSP}500${NBSP}FCFA`);
    expect(formatFcfa(1250000)).toBe(`1${NBSP}250${NBSP}000${NBSP}FCFA`);
  });
  it("arrondit les montants non entiers", () => {
    expect(formatFcfa(74.6)).toBe(`75${NBSP}FCFA`);
  });
  it("gère zéro et les petits montants", () => {
    expect(formatFcfa(0)).toBe(`0${NBSP}FCFA`);
    expect(formatFcfa(950)).toBe(`950${NBSP}FCFA`);
  });
  it("refuse les valeurs non finies", () => {
    expect(() => formatFcfa(Number.NaN)).toThrow(RangeError);
  });
});
