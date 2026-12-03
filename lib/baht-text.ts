const DIGITS = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const PLACES = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];

/** Reads up to 6 digits. `afterMillion` makes a lone trailing 1 read as "เอ็ด". */
function readGroup(group: string, afterMillion: boolean): string {
  const s = group.replace(/^0+/, "");
  if (!s) return "";
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]);
    const place = s.length - i - 1;
    if (d === 0) continue;
    if (place === 1 && d === 1) out += "สิบ";
    else if (place === 1 && d === 2) out += "ยี่สิบ";
    else if (place === 0 && d === 1 && (s.length > 1 || afterMillion)) out += "เอ็ด";
    else out += DIGITS[d] + PLACES[place];
  }
  return out;
}

function readInteger(n: string): string {
  if (n.length <= 6) return readGroup(n, false);
  const high = n.slice(0, -6);
  const low = n.slice(-6);
  return readInteger(high) + "ล้าน" + readGroup(low, true);
}

/** 1250.5 → "หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์" */
export function bahtText(amount: number): string {
  const satangTotal = Math.round(Math.abs(amount) * 100);
  const baht = Math.floor(satangTotal / 100);
  const satang = satangTotal % 100;
  if (baht === 0 && satang === 0) return "ศูนย์บาทถ้วน";
  const bahtPart = baht > 0 ? `${readInteger(String(baht))}บาท` : "";
  const satangPart = satang > 0 ? `${readGroup(String(satang), false)}สตางค์` : "ถ้วน";
  return `${amount < 0 ? "ลบ" : ""}${bahtPart}${satangPart}`;
}
