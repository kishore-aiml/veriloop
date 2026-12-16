import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VeriLoopWebsite } from './VeriLoopWebsite.tsx';
import { ConsoleWorkspace } from './ConsoleWorkspace.tsx';

test('Rendered VeriLoopWebsite: includes required sections, disclosures, historical labels, ARIA attrs, and zero secrets', () => {
  const html = renderToStaticMarkup(
    React.createElement(VeriLoopWebsite, { onOpenConsole: () => {} }),
  );

  // Landmarks and keyboard skip link
  assert.match(html, /Skip to content/);
  assert.match(html, /<header\b/);
  assert.match(html, /<main\b/);
  assert.match(html, /<footer\b/);

  // Brand, tagline, and primary Hero CTAs
  assert.match(html, /VeriLoop/);
  assert.match(html, /Generate\. Evaluate\. Improve\. Approve\./);
  assert.match(html, /href="#architecture"/);
  assert.match(html, /https:\/\/github\.com\/kishore-aiml\/veriloop/);
  assert.match(html, /https:\/\/linkedin\.com\/in\/kishorej2008/);

  // Accessibility attributes on interactive elements
  assert.match(html, /aria-controls="website-mobile-menu"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tab"/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /aria-live="polite"/);

  // Disclosed architecture & honesty guarantees
  assert.match(html, /gemini-3\.1-flash-lite/);
  assert.match(html, /Simulated Interactive Demonstration/);
  assert.match(html, /HISTORICAL VALIDATION RESULTS/);
  assert.match(html, /run_7239818e1f/);
  assert.match(html, /89 \/ 89 Automated Tests Passing/);
  assert.match(html, /39 Engine/);
  assert.match(html, /25 Gemini Pipeline/);
  assert.match(html, /15 Evaluation Runner/);
  assert.match(html, /4 Full-Stack Integration/);
  assert.match(html, /4 Website State/);
  assert.match(html, /2 Website Component/);
  assert.match(html, /Zero Permanent Self-Training or Prompt Mutation/);

  // No leaked API key shapes
  assert.doesNotMatch(html, /AIzaSy/);
});

test('Rendered ConsoleWorkspace: preserves original Evaluation Console controls and Product Overview switch', () => {
  const html = renderToStaticMarkup(
    React.createElement(ConsoleWorkspace, { onOpenWebsite: () => {} }),
  );

  assert.match(html, /Execution Console/);
  assert.match(html, /Product Overview/);
  assert.match(html, /Evaluator Mode:/);
  assert.match(html, /Scenario A/);
  assert.match(html, /Scenario B/);
  assert.match(html, /Scenario C/);
  assert.match(html, /Run Evaluation/);
  assert.doesNotMatch(html, /AIzaSy/);
});
