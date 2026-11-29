# Urdu UI Strings Pending Native-Speaker Review (Phase 3 Part A)

*These Urdu strings were drafted for RTL UI coverage and have NOT yet been reviewed by a native Urdu speaker.*

| File | Context | Urdu String |
| --- | --- | --- |
| `app/c/[token]/page.tsx` | Invalid/expired link body | `یہ تصدیقی لنک درست نہیں یا میعاد ختم ہو چکی ہے۔ براہ کرم دکاندار سے نیا لنک مانگیں۔` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Header label | `دکان کا اندراج` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Confirm button | `جی ہاں، یہ درست ہے` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Dispute button | `یہ غلط ہے` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Confirmed banner | `شکریہ! آپ نے اس اندراج کی تصدیق کر دی ہے۔` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Disputed banner | `آپ کا اعتراض درج کر لیا گیا ہے۔ دکاندار اس کا جائزہ لیں گے۔` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Optional note label | `وضاحت (اختیاری، زیادہ سے زیادہ 200 حروف)` |
| `app/c/[token]/ConfirmPublicClient.tsx` | Submit dispute button | `اعتراض بھیجیں` |
| `app/shop/page.tsx` | Needs attention clear state | `سب حسابات درست ہیں — کوئی متنازع اندراج یا گزرا ہوا وعدہ نہیں۔` |
| `app/shop/page.tsx` | Disputed entry label | `متنازع اندراج` |
| `app/shop/page.tsx` | Stale confirmation label | `2 دن سے تصدیق باقی` |
| `app/shop/page.tsx` | Broken promise label | `وعدہ گزر گیا` |
| `lib/scoring.ts` | New customer sentence | `نیا گاہک ہے: ابتدائی حد روپے {lim} میں سے روپے {rem} باقی ہیں۔` |
| `lib/scoring.ts` | Green band sentence | `ریکارڈ بہتر ہے (اسکور {score}): روپے {rem} تک مزید ادھار محفوظ ہے۔` |
| `lib/scoring.ts` | Amber band sentence | `احتیاط کریں (اسکور {score}): بقیہ محفوظ حد روپے {rem} ہے۔` |
| `lib/scoring.ts` | Red band sentence | `زیادہ خطرہ (اسکور {score}): پرانا حساب کلیئر ہونے تک نیا ادھار نہ دیں۔` |
| `lib/whatsapp.ts` | Confirmation WhatsApp text | `السلام علیکم، {shopName} پر {occurredOn} کو {amt} ({kind}) درج کیا گیا ہے۔ براہ کرم تصدیق کریں: {url}` |
| `lib/reminders.ts` | Soft/neutral/firm Urdu templates | See `buildDeterministicReminderTemplate()` in `lib/reminders.ts` |
