export function validNumber(number) {
  return typeof number === "string" && /^[1-9]\d{6,14}$/.test(number);
}
export function whatsappLink(number, message = "") {
  return validNumber(number)
    ? `https://wa.me/${number}?text=${encodeURIComponent(message)}`
    : null;
}
