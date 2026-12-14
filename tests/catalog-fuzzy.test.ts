import assert from "node:assert/strict";
import test from "node:test";
import {
  damerauLevenshtein,
  expandQueryTerms,
  expandSearchQuery,
  rankTypoMatches,
  typoMatchScore,
} from "../lib/catalog-fuzzy";

test("catalog typo matching tolerates missing letters and accents", () => {
  assert.equal(typoMatchScore("amndelen", "Amandelen naturel"), 1);
  assert.equal(typoMatchScore("pistache notn", "Pistache noten"), 1);
  assert.equal(typoMatchScore("pecan", "Pécannoten"), 0);
});

test("catalog typo matching rejects unrelated products and ranks the closest match first", () => {
  assert.equal(typoMatchScore("amndelen", "Pistachenoten"), null);
  const matches = rankTypoMatches("amndelen", [
    { id: "b", names: ["Pistachenoten"] },
    { id: "a", names: ["Amandelen naturel"] },
    { id: "c", names: ["Amandelmeel"] },
  ]);
  assert.deepEqual(matches.map((item) => item.id), ["a"]);
});

test("damerau-levenshtein treats adjacent transpositions as a single edit", () => {
  assert.equal(damerauLevenshtein("cahsew", "cashew"), 1);
  assert.equal(damerauLevenshtein("psitache", "pistache"), 1);
  assert.equal(typoMatchScore("cahsew", "Cashewnoten gezouten"), 1);
  assert.equal(typoMatchScore("psitache", "Pistachenoten gebrand"), 1);
});

test("supports singular-plural normalization and apostrophe stripping", () => {
  assert.notEqual(typoMatchScore("walnoot", "Walnoten gepeld"), null);
  assert.notEqual(typoMatchScore("abrikoos", "Gedroogde abrikozen"), null);
  assert.equal(typoMatchScore("pindas", "Pinda's gezouten"), 0);
});

test("matches NL, EN and FR synonyms and multi-word phrases", () => {
  assert.notEqual(typoMatchScore("pindakaas", "Pindapasta naturel"), null);
  assert.notEqual(typoMatchScore("peanuts", "Pinda's gebrand"), null);
  assert.notEqual(typoMatchScore("almonds", "Amandelen bruin"), null);
  assert.notEqual(typoMatchScore("noix de cajou", "Cashewnoten ongezouten"), null);
  assert.notEqual(typoMatchScore("zuidvruchten", "Gedroogd fruit mix"), null);
  assert.notEqual(typoMatchScore("zonder zout", "Amandelen ongezouten"), null);
  assert.notEqual(typoMatchScore("ongebrand", "Rauwe walnoten"), null);
  assert.notEqual(typoMatchScore("voordeelverpakking", "Kiloknallers mix"), null);
  assert.notEqual(typoMatchScore("almond flour", "Amandelmeel fijn"), null);
  assert.notEqual(typoMatchScore("pindakas", "Pindapasta"), null);
});

test("ranks exact matches ahead of synonym and typo matches", () => {
  const ranked = rankTypoMatches("pindakaas", [
    { id: "synonym", names: ["Pindapasta naturel"] },
    { id: "exact", names: ["Pindakaas crunchy"] },
  ]);
  assert.deepEqual(ranked.map((item) => item.id), ["exact", "synonym"]);
});

test("expandQueryTerms and expandSearchQuery return normalized multilingual expansions", () => {
  const peanutTerms = expandQueryTerms("pindakaas");
  assert.ok(peanutTerms.includes("pindapasta"));
  assert.ok(peanutTerms.includes("peanut butter"));
  assert.ok(peanutTerms.includes("beurre de cacahuete"));

  const phraseExpansions = expandSearchQuery("amandelen zonder zout");
  assert.ok(phraseExpansions.includes("amandelen ongezouten"));
  assert.ok(phraseExpansions.includes("amandelen unsalted"));
});
