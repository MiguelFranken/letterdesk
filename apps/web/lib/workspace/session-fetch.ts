// Only use for protected requests. Sign-in itself can return 401 for a bad password.
export async function sessionFetch(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  if (response.status === 401) {
    location.replace("/login");
  }

  return response;
}
