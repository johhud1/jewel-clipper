try {
  document.getElementById("error").textContent = decodeURIComponent(location.hash.slice(1)) || "No error details were supplied.";
} catch {
  document.getElementById("error").textContent = "The error details could not be decoded. Check the extension's service-worker console.";
}
