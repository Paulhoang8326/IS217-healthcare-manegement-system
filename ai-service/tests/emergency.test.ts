import assert from "node:assert/strict";
import { test } from "node:test";
import { hasEmergencySignal } from "../src/emergency.js";

test("recognizes explicit emergency signals with and without Vietnamese diacritics", () => {
  for (const text of [
    "Tôi đang rất khó thở, không nói được trọn câu",
    "Đặt lịch sáng mai, khó thở và không nói được hết câu",
    "Toi khong tho duoc", "Con tôi thở không nổi", "Bé đang ngưng thở",
    "Tôi không sốt nhưng đau ngực dữ dội", "Đau ngực kiểu đè ép",
    "Bố tôi bất tỉnh, gọi không đáp ứng", "Đột ngột méo miệng", "Tôi cần cấp cứu",
    "Tôi cần xe cấp cứu", "Cấp cứu!", "Tôi đột ngột sưng lưỡi", "Chảy máu không cầm được",
    "Không bị đau ngực dữ dội nhưng giờ rất khó thở",
  ]) assert.equal(hasEmergencySignal(text), true, text);
});

test("keeps negated signs and isolated nasal congestion out of the emergency route", () => {
  for (const text of [
    "Ho, sổ mũi nhưng tôi không khó thở", "Không hề bị khó thở dữ dội",
    "Không đau ngực kiểu đè ép", "Tôi không bị bất tỉnh", "Không cần cấp cứu",
    "Không thở được bằng mũi", "Nghẹt mũi, không thể thở qua mũi",
    "Không thể thở được bằng mũi", "Tôi ko bị đau ngực dữ dội", "Không có triệu chứng đau ngực dữ dội",
    "Không thở khò khè", "Ho khan", "Chọn chuyên khoa", "Đã thanh toán chưa?",
  ]) assert.equal(hasEmergencySignal(text), false, text);
});
