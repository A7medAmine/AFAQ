import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import Layout from './components/layout/Layout'
import ScrollToTop from './components/shared/ScrollToTop'
// Home stays in the entry chunk so the landing page paints without waiting on
// a second request; every other screen is split into its own chunk.
import Home from './pages/Home'

const About = lazy(() => import('./pages/About'))
const Projects = lazy(() => import('./pages/Projects'))
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'))
const Learn = lazy(() => import('./pages/Learn'))
const TutorialDetail = lazy(() => import('./pages/TutorialDetail'))
const Events = lazy(() => import('./pages/Events'))
const Gallery = lazy(() => import('./pages/Gallery'))
const JoinUs = lazy(() => import('./pages/JoinUs'))
const Registration = lazy(() => import('./pages/Registration'))
const Announcements = lazy(() => import('./pages/Announcements'))
const Contact = lazy(() => import('./pages/Contact'))
const VerifyMember = lazy(() => import('./pages/VerifyMember'))
const SharedNeeds = lazy(() => import('./pages/SharedNeeds'))
const Poll = lazy(() => import('./pages/Poll'))
const CampusVoice = lazy(() => import('./pages/CampusVoice'))
const Brand = lazy(() => import('./pages/Brand'))
const Links = lazy(() => import('./pages/Links'))
const NotFound = lazy(() => import('./pages/NotFound'))

// Member portal: members sign in to see their points, events and notices.
const PortalRoot = lazy(() => import('./portal/PortalRoot'))
const PortalShell = lazy(() => import('./portal/PortalShell'))
const PortalLogin = lazy(() => import('./portal/pages/PortalLogin'))
const PortalSetPassword = lazy(() => import('./portal/pages/SetPassword'))
const PortalHome = lazy(() => import('./portal/pages/PortalHome'))
const PortalPoints = lazy(() => import('./portal/pages/PortalPoints'))
const PortalAchievements = lazy(() => import('./portal/pages/PortalAchievements'))
const PortalEvents = lazy(() => import('./portal/pages/PortalEvents'))
const PortalTasks = lazy(() => import('./portal/pages/PortalTasks'))
const PortalNotices = lazy(() => import('./portal/pages/PortalNotices'))
const PortalProfile = lazy(() => import('./portal/pages/PortalProfile'))

// Admin — none of this should ship to public visitors.
const Login = lazy(() => import('./admin/pages/Login'))
const ResetPassword = lazy(() => import('./admin/pages/ResetPassword'))
const Dashboard = lazy(() => import('./admin/pages/Dashboard'))
const HRPage = lazy(() => import('./admin/pages/HRPage'))
const PointsPage = lazy(() => import('./admin/pages/PointsPage'))
const QuickPointsPage = lazy(() => import('./admin/pages/QuickPointsPage'))
const DepartmentPage = lazy(() => import('./admin/pages/DepartmentPage'))
const AssessmentPage = lazy(() => import('./admin/pages/AssessmentPage'))
const EventsPage = lazy(() => import('./admin/pages/EventsPage'))
const RegistrationsPage = lazy(() => import('./admin/pages/RegistrationsPage'))
const EventAttendancePage = lazy(() => import('./admin/pages/EventAttendancePage'))
const ApplicationsPage = lazy(() => import('./admin/pages/ApplicationsPage'))
const ReviewPage = lazy(() => import('./admin/pages/ReviewPage'))
const ReviewTeamsPage = lazy(() => import('./admin/pages/ReviewTeamsPage'))
const MembersPage = lazy(() => import('./admin/pages/MembersPage'))
const MemberNoticesPage = lazy(() => import('./admin/pages/MemberNoticesPage'))
const CardPrintPage = lazy(() => import('./admin/pages/CardPrintPage'))
const BadgePrintPage = lazy(() => import('./admin/pages/BadgePrintPage'))
const TasksPage = lazy(() => import('./admin/pages/TasksPage'))
const FinancePage = lazy(() => import('./admin/pages/FinancePage'))
const InventoryPage = lazy(() => import('./admin/pages/InventoryPage'))
const LabelPrintPage = lazy(() => import('./admin/pages/LabelPrintPage'))
const ShelvesPage = lazy(() => import('./admin/pages/ShelvesPage'))
const NeedsPage = lazy(() => import('./admin/pages/NeedsPage'))
const NeedListPage = lazy(() => import('./admin/pages/NeedListPage'))
const PollsPage = lazy(() => import('./admin/pages/PollsPage'))
const PollPage = lazy(() => import('./admin/pages/PollPage'))
const StudentVoicePage = lazy(() => import('./admin/pages/StudentVoicePage'))
const BorrowingPage = lazy(() => import('./admin/pages/BorrowingPage'))
const ProjectsPage = lazy(() => import('./admin/pages/ProjectsPage'))
const TutorialsPage = lazy(() => import('./admin/pages/TutorialsPage'))
const TutorialEditorPage = lazy(() => import('./admin/pages/TutorialEditorPage'))
const GalleryPage = lazy(() => import('./admin/pages/GalleryPage'))
const MediaPlannerPage = lazy(() => import('./admin/pages/MediaPlannerPage'))
const FrameStudioPage = lazy(() => import('./admin/pages/FrameStudioPage'))
const MessagesPage = lazy(() => import('./admin/pages/MessagesPage'))
const AnnouncementsPage = lazy(() => import('./admin/pages/AnnouncementsPage'))
const LinksPage = lazy(() => import('./admin/pages/LinksPage'))
const QrGeneratorPage = lazy(() => import('./admin/pages/QrGeneratorPage'))
const EmailPage = lazy(() => import('./admin/pages/EmailPage'))
const AdminUsersPage = lazy(() => import('./admin/pages/AdminUsersPage'))
const SettingsPage = lazy(() => import('./admin/pages/SettingsPage'))
const AIKnowledgePage = lazy(() => import('./admin/pages/AIKnowledgePage'))
const ActivityPage = lazy(() => import('./admin/pages/ActivityPage'))
const AdminNotFound = lazy(() => import('./admin/pages/NotFound'))
const ProtectedRoute = lazy(() => import('./admin/components/guards/ProtectedRoute'))
const RoleGuard = lazy(() => import('./admin/components/guards/RoleGuard'))
const Chatbot = lazy(() => import('./components/chatbot/Chatbot'))

export default function App() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // The visitor chatbot is for the public site; it used to float over the
  // admin console too, covering the toast area. The brand kit is a design
  // reference page, so keep the mascot off it as well.
  const hideChatbot = /^\/(admin|brand|links|p)(\/|$)/.test(pathname)

  // The chatbot (mascot avatar + framer) is ~60 KB gzip; fetch it once the
  // browser is idle so it never competes with the landing page's first paint.
  const [chatbotReady, setChatbotReady] = useState(false)
  useEffect(() => {
    const ready = () => setChatbotReady(true)
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(ready, { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(ready, 2000)
    return () => clearTimeout(id)
  }, [])

  useEffect(() => {
    const hash = window.location.hash
    if (hash.includes('type=recovery') && !window.location.pathname.includes('/admin/reset-password')) {
      navigate('/admin/reset-password' + hash, { replace: true })
    }
  }, [navigate])

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={null}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/learn/:slug" element={<TutorialDetail />} />
            <Route path="/events" element={<Events />} />
            <Route path="/gallery" element={<Gallery />} />
            <Route path="/join" element={<JoinUs />} />
            <Route path="/register" element={<Registration />} />
            <Route path="/announcements" element={<Announcements />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/student-voice" element={<CampusVoice />} />
            <Route path="/brand" element={<Brand />} />
            <Route path="/portal" element={<PortalRoot />}>
              <Route path="login" element={<PortalLogin />} />
              <Route path="set-password" element={<PortalSetPassword />} />
              <Route element={<PortalShell />}>
                <Route index element={<PortalHome />} />
                <Route path="points" element={<PortalPoints />} />
                <Route path="achievements" element={<PortalAchievements />} />
                <Route path="events" element={<PortalEvents />} />
                <Route path="tasks" element={<PortalTasks />} />
                <Route path="notices" element={<PortalNotices />} />
                <Route path="profile" element={<PortalProfile />} />
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="/verify/:memberCode" element={<VerifyMember />} />
          {/* Read-only needs list behind a share link; no console account needed. */}
          <Route path="/needs/share/:token" element={<SharedNeeds />} />
          {/* A poll's public page; its link goes on social media and posters. */}
          <Route path="/p/:slug" element={<Poll />} />
          {/* The QR on posters lands here, so it stands alone like /verify. */}
          <Route path="/links" element={<Links />} />

          {/* Admin Routes */}
          <Route path="/admin/login" element={<Login />} />
          <Route path="/admin/reset-password" element={<ResetPassword />} />
          {/* Every screen is guarded by the same permission the sidebar uses to
              decide whether to show its link. */}
          <Route path="/admin" element={<ProtectedRoute />}>
            <Route index element={<Dashboard />} />
            <Route path="events" element={
              <RoleGuard permission="events.manage"><EventsPage /></RoleGuard>
            } />
            <Route path="registrations" element={
              <RoleGuard permission="events.registrations.manage"><RegistrationsPage /></RoleGuard>
            } />
            <Route path="registrations/attendance" element={
              <RoleGuard permission="events.registrations.manage"><EventAttendancePage /></RoleGuard>
            } />
            <Route path="events/:id/check-in" element={
              <RoleGuard permission="events.registrations.manage"><EventAttendancePage /></RoleGuard>
            } />
            <Route path="registrations/badges" element={
              <RoleGuard permission="events.registrations.manage"><BadgePrintPage source="registrations" /></RoleGuard>
            } />
            <Route path="hr" element={
              <RoleGuard permission="hr.manage"><HRPage /></RoleGuard>
            } />
            <Route path="points" element={
              <RoleGuard permission="points.manage"><PointsPage /></RoleGuard>
            } />
            <Route path="points/quick" element={
              <RoleGuard permission="points.manage"><QuickPointsPage /></RoleGuard>
            } />
            <Route path="department" element={
              <RoleGuard permission="department.view"><DepartmentPage /></RoleGuard>
            } />
            <Route path="assessment" element={
              <RoleGuard permission="department.view"><AssessmentPage /></RoleGuard>
            } />
            <Route path="review" element={
              <RoleGuard permission="applications.review"><ReviewPage /></RoleGuard>
            } />
            <Route path="teams" element={
              <RoleGuard permission="membership.manage"><ReviewTeamsPage /></RoleGuard>
            } />
            <Route path="applications" element={
              <RoleGuard permission="membership.manage"><ApplicationsPage /></RoleGuard>
            } />
            <Route path="members" element={
              <RoleGuard permission="membership.manage"><MembersPage /></RoleGuard>
            } />
            <Route path="members/:id/card" element={
              <RoleGuard permission="membership.manage"><CardPrintPage /></RoleGuard>
            } />
            <Route path="members/cards" element={
              <RoleGuard permission="membership.manage"><CardPrintPage /></RoleGuard>
            } />
            <Route path="members/badges" element={
              <RoleGuard permission="membership.manage"><BadgePrintPage source="members" /></RoleGuard>
            } />
            <Route path="board" element={<Navigate to="/admin/members" replace />} />
            <Route path="tasks" element={
              <RoleGuard permission="tasks.manage"><TasksPage /></RoleGuard>
            } />
            <Route path="finance" element={
              <RoleGuard permission="finance.manage"><FinancePage /></RoleGuard>
            } />
            <Route path="inventory" element={
              <RoleGuard permission="inventory.manage"><InventoryPage /></RoleGuard>
            } />
            <Route path="inventory/:id/label" element={
              <RoleGuard permission="inventory.manage"><LabelPrintPage /></RoleGuard>
            } />
            <Route path="inventory/labels" element={
              <RoleGuard permission="inventory.manage"><LabelPrintPage /></RoleGuard>
            } />
            <Route path="inventory/shelves" element={
              <RoleGuard permission="inventory.manage"><ShelvesPage /></RoleGuard>
            } />
            <Route path="inventory/shelves/labels" element={
              <RoleGuard permission="inventory.manage"><LabelPrintPage kind="shelves" /></RoleGuard>
            } />
            <Route path="borrowing" element={
              <RoleGuard permission="inventory.manage"><BorrowingPage /></RoleGuard>
            } />
            <Route path="needs" element={
              <RoleGuard permission="needs.manage"><NeedsPage /></RoleGuard>
            } />
            <Route path="needs/:id" element={
              <RoleGuard permission="needs.manage"><NeedListPage /></RoleGuard>
            } />
            <Route path="projects" element={
              <RoleGuard permission="projects.manage"><ProjectsPage /></RoleGuard>
            } />
            <Route path="tutorials" element={
              <RoleGuard permission="tutorials.manage"><TutorialsPage /></RoleGuard>
            } />
            <Route path="tutorials/:id" element={
              <RoleGuard permission="tutorials.manage"><TutorialEditorPage /></RoleGuard>
            } />
            <Route path="media" element={
              <RoleGuard permission="media.manage"><MediaPlannerPage /></RoleGuard>
            } />
            <Route path="media/studio" element={
              <RoleGuard permission="media.manage"><FrameStudioPage /></RoleGuard>
            } />
            <Route path="gallery" element={
              <RoleGuard permission="gallery.manage"><GalleryPage /></RoleGuard>
            } />
            <Route path="messages" element={
              <RoleGuard permission="messages.view"><MessagesPage /></RoleGuard>
            } />
            <Route path="announcements" element={
              <RoleGuard permission="announcements.manage"><AnnouncementsPage /></RoleGuard>
            } />
            <Route path="notices" element={
              <RoleGuard permission="announcements.manage"><MemberNoticesPage /></RoleGuard>
            } />
            <Route path="links" element={
              <RoleGuard permission="links.manage"><LinksPage /></RoleGuard>
            } />
            <Route path="polls" element={
              <RoleGuard permission="polls.manage"><PollsPage /></RoleGuard>
            } />
            <Route path="polls/:id" element={
              <RoleGuard permission="polls.manage"><PollPage /></RoleGuard>
            } />
            <Route path="student-voice" element={
              <RoleGuard permission="polls.manage"><StudentVoicePage /></RoleGuard>
            } />
            <Route path="qr" element={<QrGeneratorPage />} />
            <Route path="email" element={
              <RoleGuard permission="email.send"><EmailPage /></RoleGuard>
            } />
            <Route path="admins" element={
              <RoleGuard permission="admin_users.manage"><AdminUsersPage /></RoleGuard>
            } />
            <Route path="ai-knowledge" element={
              <RoleGuard permission="ai_knowledge.manage"><AIKnowledgePage /></RoleGuard>
            } />
            <Route path="activity" element={
              <RoleGuard permission="activity.view"><ActivityPage /></RoleGuard>
            } />
            <Route path="settings" element={
              <RoleGuard permission="settings.manage"><SettingsPage /></RoleGuard>
            } />
            <Route path="*" element={<AdminNotFound />} />
          </Route>
        </Routes>
      </Suspense>
      {!hideChatbot && chatbotReady && (
        <Suspense fallback={null}><Chatbot /></Suspense>
      )}
    </>
  )
}
