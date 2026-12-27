const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { TOPICS, answerTimesQuestion } = require("../features/ai/times-knowledge");

test("reviewed answers match their exact questions and reference existing implementations", () => {
  const reviewed = TOPICS.filter((topic) => topic.question);
  assert.ok(reviewed.length >= 10, `expected >= 10 reviewed topics, got ${reviewed.length}`);
  for (const topic of reviewed) {
    assert.equal(answerTimesQuestion(topic.question), topic.answer);
    for (const source of topic.sources) assert.ok(existsSync(resolve(__dirname, "../..", source)), source);
  }
  assert.match(answerTimesQuestion("คำสั่งไหนใช้ AI quota?"), /ไม่เรียก Gemini/);
  assert.equal(answerTimesQuestion("ช่วยแบ่งงานทำรายงาน 3 ชั่วโมงพรุ่งนี้"), null);
});

test("every reachable general question has a deterministic backend answer", async () => {
  const tree = await import(pathToFileURL(resolve(__dirname, "../../frontend/src/domains/ai/product-knowledge-questions.js")).href);
  const groups = tree.getProductKnowledgeGroups();
  assert.ok(Array.isArray(groups) && groups.length >= 5, "expected at least 5 knowledge groups");
  for (const group of groups) {
    assert.ok(group.id && group.label && group.shortLabel, "group metadata must be present");
    assert.ok(Array.isArray(group.questions) && group.questions.length >= 2, `group ${group.id} should have questions`);
  }
  const pending = [...tree.getProductKnowledgeRootQuestions()];
  const visited = new Set();
  while (pending.length) {
    const question = pending.shift();
    if (visited.has(question)) continue;
    visited.add(question);
    assert.ok(answerTimesQuestion(question), question);
    pending.push(...tree.getProductKnowledgeFollowUps(question));
  }
  for (const topic of TOPICS.filter((item) => item.question)) assert.ok(visited.has(topic.question), topic.question);
});
