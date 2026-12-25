# Mirsad Mobile (Android / Capacitor)

نفس كود Angular وبيانات Supabase، متغلف كتطبيق أندرويد بـ Capacitor.

## أسرع طريقة: APK من GitHub Actions
1. ادخل تبويب **Actions** في الريبو واختار **Mirsad Android APK**.
2. دوس **Run workflow** على برانش `mobile-app`.
3. لما يخلص، نزّل الـ artifact اللي اسمه `mirsad-debug-apk` وثبّت `app-debug.apk` على الموبايل.

دي نسخة Debug للتجربة والتثبيت المباشر. نسخة النشر على Google Play محتاجة Release build بمفتاح توقيع خاص بيك.

## على اللابتوب (Android Studio)
```bash
npm install
npm run build
npx cap add android   # أول مرة بس
npx cap sync android
npx cap open android
```
ومن Android Studio: Run على الموبايل، أو Build > Build APK(s).

## ملحوظات
- appId: `com.mohamedreda.mirsad`
- صلاحية الكاميرا بتتضاف تلقائيًا في الـ workflow عشان الباركود سكانر.
- الـ Service Worker بيقف جوه التطبيق النيتف عشان ما يحبسش نسخة قديمة في الكاش.
- المرتجعات مش مخزون، وكمياتها ما تدخلش في المخزون أو الصلاحية، والهالك مش مخزون قابل للبيع — نفس منطق الويب من غير تغيير.
