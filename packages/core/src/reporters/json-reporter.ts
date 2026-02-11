import type { PRAnalysisResult } from '../types/index.js';

export class JsonReporter {
  generate(result: PRAnalysisResult): string {
    return JSON.stringify(result, null, 2);
  }
}
