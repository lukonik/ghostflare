import { expect } from "vitest";

// Each repeated filter must parse on its own before Ghost combines them.
export async function checkDirectoryFilters(
  url: string,
  resource: "newsletters" | "recommendations",
  id: string,
) {
  const get = (query: string) => fetch(url + "&" + query);
  const unfiltered = await get("filter=");
  expect(unfiltered.status).toBe(200);
  const body = await unfiltered.json();
  expect(body[resource].length).toBeGreaterThan(1);
  for (const key of ["filter", "filter[]"]) {
    const valid = await get(key + "=id:missing&" + key + "=id:" + id);
    expect(valid.status).toBe(200);
    expect((await valid.json())[resource]).toEqual([expect.objectContaining({ id })]);
  }
  for (const query of [
    "filter=id:[abc&filter=def]",
    "filter=id:'abc&filter=def'",
    "filter=(id:abc&filter=id:def)",
    "filter[]=",
  ]) {
    const response = await get(query);
    expect(response.status, query).toBe(400);
    expect((await response.json()).errors[0], query).toMatchObject({
      type: "BadRequestError",
      message: "Request not understood error, cannot list " + resource + ".",
      code: "FILTER_SYNTAX",
      context: "Error parsing filter",
    });
  }
}
