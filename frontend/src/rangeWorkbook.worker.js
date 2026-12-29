import { createTemplate, readWorkbook } from "./rangeWorkbook.mjs";

self.onmessage = async ({ data }) => {
  try {
    const result = data instanceof ArrayBuffer ? await readWorkbook(data) : await createTemplate(data || []);
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: err.message || "Could not process the workbook." });
  }
};
