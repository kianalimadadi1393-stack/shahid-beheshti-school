# راهنمای نصب و راه‌اندازی سامانه روی دامنه ایرانی (.ir)

این سامانه بدون نیاز به فیلترشکن و بدون وابستگی اجباری به سرویس‌های گوگل یا فایربیس طراحی شده است. تمام فونت‌ها (وزیرمتن و IBM Plex Mono)، پایگاه‌داده (`./data/school-db.json`)، فایل‌های آپلودشده (`./data/uploads`)، کلاس آنلاین و تخته هوشمند به‌صورت کامل روی سرور خودتان اجرا می‌شوند.

---

## ۱. پیش‌نیازهای سرور (سرور مجازی ایران - Ubuntu 22.04 / 24.04)

- **Node.js نسخه ۲۲ یا بالاتر** (اجرای مستقیم `server.ts` بدون ابزار اضافه)
- **Nginx** (برای اتصال دامنه `.ir` و گواهی SSL)
- **Certbot** (برای فعال‌سازی HTTPS — **الزامی** برای دسترسی مرورگرهای موبایل و دسکتاپ به دوربین و میکروفون کلاس آنلاین)
- **PM2** (برای روشن ماندن دائمی سامانه پس از ریبوت سرور)

```bash
# نصب Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx
sudo npm install -g pm2
```

---

## ۲. نصب، ساخت و تنظیم متغیرهای محیطی

فایل `.env` را از روی `.env.example` بسازید و مقادیر را تنظیم کنید:

```bash
cp .env.example .env
```

مقادیر پیشنهادی داخل `.env`:

```env
PORT=3000
APP_URL="https://beheshti-garmsar.ir"
SESSION_SECRET="یک-رشته-طولانی-و-تصادفی-حداقل-۳۲-کاراکتر"
STUN_URL="stun:stun.l.google.com:19302"
# در صورت نصب TURN روی سرور خودتان:
TURN_URL="turn:turn.beheshti-garmsar.ir:3478"
TURN_USERNAME="school_user"
TURN_CREDENTIAL="رمز-قوی-سرور-TURN"
```

سپس وابستگی‌ها را نصب و نسخه تولید (Production) را بسازید و اجرا کنید:

```bash
npm install
npm run build
pm2 start "npm start" --name beheshti-school
pm2 save
pm2 startup
```

> **نکته مهم پشتیبان‌گیری:** تمامی اطلاعات کاربران، کلاس‌ها، نمرات، برنامه کلاسی و فایل‌ها در پوشه `data/` ذخیره می‌شوند. کافی است از پوشه `data/` به‌صورت روزانه نسخه پشتیبان (Backup) تهیه کنید.

---

## ۳. تنظیم Nginx برای دامنه `.ir` و WebSocket کلاس آنلاین

فایل تنظیمات Nginx را بسازید (`/etc/nginx/sites-available/beheshti-school`):

```nginx
server {
    listen 80;
    server_name yourdomain.ir www.yourdomain.ir;

    client_max_body_size 30M;

    # وب‌سوکت تخته هوشمند و سیگنالینگ کلاس آنلاین
    location /ws/classroom {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }

    # درخواست‌های API و صفحات سایت
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

فعال‌سازی سایت و دریافت گواهی SSL رایگان:

```bash
sudo ln -s /etc/nginx/sites-available/beheshti-school /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d yourdomain.ir -d www.yourdomain.ir
```

---

## ۴. راه‌اندازی سرور TURN داخلی (پیشنهادی برای اینترنت همراه ایران)

برای اینکه ارتباط صوتی و تصویری دانش‌آموزان روی اینترنت همراه (همراه اول، ایرانسل، رایتل) بدون مشکل برقرار شود، نصب **Coturn** روی همان سرور ایران پیشنهاد می‌شود:

```bash
sudo apt-get install -y coturn
```

در فایل `/etc/turnserver.conf`:

```ini
listening-port=3478
fingerprint
lt-cred-mech
user=school_user:رمز-قوی-سرور-TURN
realm=yourdomain.ir
```

سپس پورت `3478` (TCP و UDP) و رنج UDP `49152:65535` را در فایروال باز کرده و سرویس را فعال کنید:

```bash
sudo systemctl enable --now coturn
```

پس از تنظیم، آدرس `TURN_URL`، `TURN_USERNAME` و `TURN_CREDENTIAL` را در فایل `.env` قرار دهید و `pm2 restart beheshti-school` را اجرا کنید.
