# Saga Vacation Booking Simulator

محاكاة بـ Node.js وJavaScript لفكرة Saga Pattern داخل نظام موزع للحجز.

## What it does

- يحاكي خطوات `Flight`, `Hotel`, `Taxi`, `Payment`, ثم `Notification`.
- ينفذ التعويضات بالعكس عند فشل أي خطوة أساسية.
- يعرض الأحداث مباشرة في الطرفية أثناء التنفيذ.
- يوفر HTTP API بسيط لتجربة السيناريوهات.
- يحتوي على retry/backoff وDLQ محاكاة داخل طبقة الرسائل.
- يوفّر سيناريوهات جاهزة للشبكة البطيئة/المنقطعة والضغط العالي.

## Run

```bash
npm start
```

ثم جرّب:

- `GET /health`
- `GET /api/scenarios`
- `POST /api/bookings`
- `POST /api/bookings/demo`
- `POST /api/bookings/demo/hotel-outage`
- `POST /api/bookings/demo/network-outage`
- `POST /api/bookings/demo/slow-taxi`
- `POST /api/bookings/demo/broker-retry`
- `POST /api/bookings/demo/broker-dlq`
- `POST /api/bookings/load-test`

## Demo

```bash
npm run demo
```

## Example request

```json
{
  "bookingId": "booking-1001",
  "failStep": "hotel",
  "delayMs": 150
}
```

## Load test example

```json
{
  "count": 25,
  "scenarioName": "slowTaxi"
}
```

## Example response shape

```json
{
  "status": "failed",
  "bookingId": "booking-1001",
  "failedStep": "hotel",
  "reason": "hotel service failed",
  "completedSteps": ["flight"],
  "compensations": [
    {
      "stepName": "flight",
      "status": "completed"
    }
  ]
}
```