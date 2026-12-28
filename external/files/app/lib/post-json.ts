/** POSTs `body` as JSON to `path`, for the JSON it answers with. */
export async function postJson<Answer>(
  path: string,
  body: unknown,
  signal: AbortSignal,
): Promise<Answer> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as Answer;
}
