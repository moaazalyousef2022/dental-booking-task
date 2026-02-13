import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import './App.css'

const STORAGE_KEY = 'dental-booking-patients-v1'
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const BOOKING_TYPES = {
  prebooked: 'مسبق',
  walkin: 'مباشر',
  emergency: 'حالة إسعافية',
}
const STATUS_LABELS = {
  upcoming: 'قادم',
  waiting: 'في الانتظار',
  in_treatment: 'قيد المعالجة',
  done: 'مكتمل',
  cancelled: 'ملغي',
}
const schema = z.object({
  fullName: z.string().trim().min(3, 'الاسم يجب أن يحتوي 3 أحرف على الأقل'),
  phone: z
    .string()
    .trim()
    .regex(/^\d{9,15}$/, 'رقم الهاتف يجب أن يحتوي أرقام فقط (9 - 15)'),
  bloodGroup: z.enum(BLOOD_GROUPS, { message: 'اختر زمرة دم صحيحة' }),
  bookingType: z.enum(['prebooked', 'walkin', 'emergency'], {
    message: 'اختر نوع الحجز',
  }),
  appointmentAt: z
    .string()
    .min(1, 'تاريخ الحجز مطلوب')
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'تاريخ غير صالح'),
})

const initialPatients = [
  {
    id: crypto.randomUUID(),
    fullName: 'محمد أحمد',
    phone: '963944123456',
    bloodGroup: 'A+',
    bookingType: 'prebooked',
    appointmentAt: '2026-02-13T10:00',
    status: 'upcoming',
    createdAt: new Date().toISOString(),
  },
  {
    id: crypto.randomUUID(),
    fullName: 'سارة خالد',
    phone: '963955654321',
    bloodGroup: 'O+',
    bookingType: 'walkin',
    appointmentAt: '2026-02-13T09:30',
    status: 'waiting',
    createdAt: new Date().toISOString(),
  },
]

function formatDateTime(value) {
  return new Intl.DateTimeFormat('ar', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function loadPatients() {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return initialPatients

  try {
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : initialPatients
  } catch {
    return initialPatients
  }
}

function App() {
  const [patients, setPatients] = useState(loadPatients)
  const [feedback, setFeedback] = useState({ type: '', text: '' })
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: '',
      phone: '',
      bloodGroup: 'A+',
      bookingType: 'prebooked',
      appointmentAt: '',
    },
  })

  const buckets = useMemo(() => {
    const upcoming = patients
      .filter((patient) => patient.status === 'upcoming')
      .sort((a, b) => new Date(a.appointmentAt) - new Date(b.appointmentAt))
    const waiting = patients
      .filter((patient) => patient.status === 'waiting')
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    const current = patients.find((patient) => patient.status === 'in_treatment')
    return { upcoming, waiting, current }
  }, [patients])

  function persist(nextPatients) {
    setPatients(nextPatients)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextPatients))
  }

  function onCreateBooking(formData) {
    const normalizedPhone = formData.phone.trim()
    const duplicate = patients.some(
      (patient) =>
        patient.fullName.trim() === formData.fullName.trim() &&
        patient.phone === normalizedPhone &&
        patient.appointmentAt === formData.appointmentAt &&
        patient.status !== 'cancelled',
    )

    if (duplicate) {
      setFeedback({ type: 'danger', text: 'يوجد حجز مطابق مسبقًا لهذا المريض.' })
      return
    }

    const nextPatient = {
      id: crypto.randomUUID(),
      fullName: formData.fullName.trim(),
      phone: normalizedPhone,
      bloodGroup: formData.bloodGroup,
      bookingType: formData.bookingType,
      appointmentAt: formData.appointmentAt,
      status: formData.bookingType === 'prebooked' ? 'upcoming' : 'waiting',
      createdAt: new Date().toISOString(),
    }

    persist([nextPatient, ...patients])
    setFeedback({ type: 'success', text: 'تمت إضافة الحجز بنجاح.' })
    reset({
      fullName: '',
      phone: '',
      bloodGroup: 'A+',
      bookingType: 'prebooked',
      appointmentAt: '',
    })
  }

  function markArrival(patientId) {
    const nextPatients = patients.map((patient) =>
      patient.id === patientId && patient.status === 'upcoming'
        ? { ...patient, status: 'waiting' }
        : patient,
    )
    persist(nextPatients)
  }

  function startTreatment(patientId) {
    const hasSelectedWaiting = patients.some(
      (patient) => patient.id === patientId && patient.status === 'waiting',
    )
    if (!hasSelectedWaiting) return

    const nextPatients = patients.map((patient) => {
      if (patient.status === 'in_treatment') {
        return { ...patient, status: 'done' }
      }
      if (patient.id === patientId) {
        return { ...patient, status: 'in_treatment' }
      }
      return patient
    })
    persist(nextPatients)
  }

  function finishCurrent(patientId) {
    const nextPatients = patients.map((patient) =>
      patient.id === patientId && patient.status === 'in_treatment'
        ? { ...patient, status: 'done' }
        : patient,
    )
    persist(nextPatients)
  }

  function cancelBooking(patientId) {
    const patient = patients.find((entry) => entry.id === patientId)
    if (!patient) return

    if (patient.bookingType !== 'prebooked' || patient.status !== 'upcoming') {
      setFeedback({
        type: 'danger',
        text: 'الإلغاء مسموح فقط للحجوزات المسبقة غير الموجودة في العيادة.',
      })
      return
    }

    const nextPatients = patients.map((entry) =>
      entry.id === patientId ? { ...entry, status: 'cancelled' } : entry,
    )
    persist(nextPatients)
  }

  return (
    <main className="booking-app py-4 py-md-5" dir="rtl">
      <div className="container">
        <section className="hero-panel p-4 p-lg-5 mb-4 mb-lg-5">
          <p className="hero-eyebrow mb-2">Dental Clinic Workflow</p>
          <h1 className="h2 mb-2">لوحة إدارة حجوزات عيادة الأسنان</h1>
          <p className="mb-0 text-secondary">
            إدارة المريض الحالي، قائمة الانتظار، والحجوزات القادمة من شاشة واحدة.
          </p>
        </section>

        <section className="card border-0 shadow-sm booking-form-card mb-4 mb-lg-5">
          <div className="card-body p-4">
            <h2 className="h5 mb-3">إضافة حجز جديد</h2>
            <form className="row g-3" onSubmit={handleSubmit(onCreateBooking)} noValidate>
              <div className="col-12 col-md-6">
                <label htmlFor="fullName" className="form-label">
                  اسم المريض
                </label>
                <input
                  id="fullName"
                  type="text"
                  className={`form-control ${errors.fullName ? 'is-invalid' : ''}`}
                  {...register('fullName')}
                />
                <div className="invalid-feedback">{errors.fullName?.message}</div>
              </div>

              <div className="col-12 col-md-6">
                <label htmlFor="phone" className="form-label">
                  رقم الهاتف
                </label>
                <input
                  id="phone"
                  type="tel"
                  className={`form-control ${errors.phone ? 'is-invalid' : ''}`}
                  {...register('phone')}
                />
                <div className="invalid-feedback">{errors.phone?.message}</div>
              </div>

              <div className="col-12 col-md-4">
                <label htmlFor="bloodGroup" className="form-label">
                  زمرة الدم
                </label>
                <select
                  id="bloodGroup"
                  className={`form-select ${errors.bloodGroup ? 'is-invalid' : ''}`}
                  {...register('bloodGroup')}
                >
                  {BLOOD_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
                <div className="invalid-feedback">{errors.bloodGroup?.message}</div>
              </div>

              <div className="col-12 col-md-4">
                <label htmlFor="bookingType" className="form-label">
                  نوع الحجز
                </label>
                <select
                  id="bookingType"
                  className={`form-select ${errors.bookingType ? 'is-invalid' : ''}`}
                  {...register('bookingType')}
                >
                  <option value="prebooked">مسبق</option>
                  <option value="walkin">مباشر</option>
                  <option value="emergency">حالة إسعافية</option>
                </select>
                <div className="invalid-feedback">{errors.bookingType?.message}</div>
              </div>

              <div className="col-12 col-md-4">
                <label htmlFor="appointmentAt" className="form-label">
                  تاريخ ووقت الحجز
                </label>
                <input
                  id="appointmentAt"
                  type="datetime-local"
                  className={`form-control ${errors.appointmentAt ? 'is-invalid' : ''}`}
                  {...register('appointmentAt')}
                />
                <div className="invalid-feedback">{errors.appointmentAt?.message}</div>
              </div>

              <div className="col-12 d-flex align-items-center gap-2 flex-wrap">
                <button type="submit" className="btn btn-primary px-4" disabled={isSubmitting}>
                  حفظ الحجز
                </button>
                {feedback.text && (
                  <div className={`alert py-2 px-3 mb-0 small alert-${feedback.type}`}>
                    {feedback.text}
                  </div>
                )}
              </div>
            </form>
          </div>
        </section>

        <section className="row g-4">
          <div className="col-12 col-lg-4">
            <BookingColumn title="المرضى القادمون" tone="upcoming" count={buckets.upcoming.length}>
              {buckets.upcoming.length === 0 ? (
                <EmptyState text="لا توجد حجوزات قادمة." />
              ) : (
                buckets.upcoming.map((patient) => (
                  <PatientCard key={patient.id} patient={patient}>
                    <button
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => markArrival(patient.id)}
                    >
                      وصل للعيادة
                    </button>
                    <button
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => cancelBooking(patient.id)}
                    >
                      إلغاء الحجز
                    </button>
                  </PatientCard>
                ))
              )}
            </BookingColumn>
          </div>

          <div className="col-12 col-lg-4">
            <BookingColumn title="المرضى في الانتظار" tone="waiting" count={buckets.waiting.length}>
              {buckets.waiting.length === 0 ? (
                <EmptyState text="لا يوجد مرضى في الانتظار." />
              ) : (
                buckets.waiting.map((patient) => (
                  <PatientCard key={patient.id} patient={patient}>
                    <button
                      className="btn btn-sm btn-success"
                      onClick={() => startTreatment(patient.id)}
                    >
                      بدء المعالجة
                    </button>
                  </PatientCard>
                ))
              )}
            </BookingColumn>
          </div>

          <div className="col-12 col-lg-4">
            <BookingColumn title="المريض الحالي" tone="current" count={buckets.current ? 1 : 0}>
              {!buckets.current ? (
                <EmptyState text="لا يوجد مريض قيد المعالجة حاليًا." />
              ) : (
                <PatientCard patient={buckets.current}>
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={() => finishCurrent(buckets.current.id)}
                  >
                    إنهاء المعالجة
                  </button>
                </PatientCard>
              )}
            </BookingColumn>
          </div>
        </section>
      </div>
    </main>
  )
}

function BookingColumn({ title, tone, count, children }) {
  return (
    <article className={`booking-column booking-column-${tone} h-100`}>
      <header className="d-flex align-items-center justify-content-between mb-3">
        <h2 className="h6 mb-0">{title}</h2>
        <span className="badge rounded-pill text-bg-light">{count}</span>
      </header>
      <div className="d-flex flex-column gap-3">{children}</div>
    </article>
  )
}

function EmptyState({ text }) {
  return <p className="empty-state mb-0">{text}</p>
}

function PatientCard({ patient, children }) {
  return (
    <section className="patient-card">
      <header className="d-flex align-items-center justify-content-between gap-2 mb-2">
        <h3 className="h6 mb-0">{patient.fullName}</h3>
        <span className={`badge ${badgeClassForType(patient.bookingType)}`}>
          {BOOKING_TYPES[patient.bookingType]}
        </span>
      </header>
      <div className="patient-meta small text-secondary">
        <p className="mb-1">
          <strong>الهاتف:</strong> {patient.phone}
        </p>
        <p className="mb-1">
          <strong>زمرة الدم:</strong> {patient.bloodGroup}
        </p>
        <p className="mb-1">
          <strong>تاريخ الحجز:</strong> {formatDateTime(patient.appointmentAt)}
        </p>
        <p className="mb-0">
          <strong>الحالة:</strong> {STATUS_LABELS[patient.status]}
        </p>
      </div>
      {children && <footer className="d-flex gap-2 flex-wrap mt-3">{children}</footer>}
    </section>
  )
}

function badgeClassForType(type) {
  if (type === 'emergency') return 'text-bg-danger'
  if (type === 'walkin') return 'text-bg-warning'
  return 'text-bg-primary'
}

export default App
