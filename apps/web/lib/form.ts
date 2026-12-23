export function textField(data: FormData, key: string) {
  const value = data.get(key);
  if (typeof value !== "string") {
    throw Error("Expected text for " + key);
  }

  return value;
}
