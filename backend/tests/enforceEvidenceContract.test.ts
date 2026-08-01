import { enforceEvidenceContract } from '../src/services/llm/llmAnalyzer';

test('enforceEvidenceContract converts disclosed with no quotes to silent', () => {
  const mockResult: any = {
    structuredData: {
      risks: {
        status: 'disclosed',
        details: [],
        evidence_quotes: []
      }
    }
  };
  const fixed = enforceEvidenceContract(mockResult, []);
  expect(fixed.structuredData.risks.status).toBe('silent');
});
