import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ACADEMY_COPY, EMPTY_ACADEMY_HOME, assembleAcademyHome, type AcademyHomePayload } from '@/lib/academy'
import { ACADEMY_COURSES, ACADEMY_TRACKS } from '@/lib/academy-catalog'
import { clearCachedUser } from '@/lib/auth-session'

const mockUseLoaderData = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (config: any) => ({
    ...config,
    options: config,
    useLoaderData: () => mockUseLoaderData(),
  }),
  useLocation: ({ select }: any) => select({ pathname: '/academy' }),
  useRouter: () => undefined,
  Link: ({ children, to, params, ...props }: any) => (
    <a href={typeof params?.slug === 'string' ? `${to}/${params.slug}` : to} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
  },
}))

vi.mock('@/lib/server/academy-api', () => ({
  getAcademyHomeFn: vi.fn(),
  enrollAcademyCourseFn: vi.fn(),
}))

import { authClient } from '@/lib/auth-client'
import { Route } from './index'
import { Route as CertificatesRoute } from './certificates/index'

function homeFixture(): AcademyHomePayload {
  return assembleAcademyHome({
    tracks: ACADEMY_TRACKS.map((track) => ({
      id: track.id,
      slug: track.slug,
      title: track.title,
      subtitle: track.subtitle,
      description: track.description,
      level: track.level,
      estimatedHours: track.estimatedHours,
      outcomes: track.outcomes,
      coverImageUrl: track.coverImageUrl,
      sortOrder: track.sortOrder,
    })),
    courses: ACADEMY_COURSES.map((course) => ({
      id: course.id,
      slug: course.slug,
      code: course.code,
      title: course.title,
      subtitle: course.subtitle,
      description: course.description,
      category: course.category,
      level: course.level,
      instructorName: course.instructorName,
      instructorTitle: course.instructorTitle,
      estimatedMinutes: course.estimatedMinutes,
      outcomes: course.outcomes,
      coverImageUrl: course.coverImageUrl,
      sortOrder: course.sortOrder,
    })),
    links: ACADEMY_TRACKS.flatMap((track) =>
      track.courseIds.map((courseId, index) => ({
        trackId: track.id,
        courseId,
        sortOrder: index + 1,
        required: true,
      })),
    ),
    modules: [],
    lessons: ACADEMY_COURSES.flatMap((course) =>
      course.modules.flatMap((module) =>
        module.lessons.map((lesson, index) => ({
          id: lesson.id,
          courseId: course.id,
          moduleId: module.id,
          slug: lesson.slug,
          title: lesson.title,
          summary: lesson.summary,
          kind: lesson.kind,
          durationSeconds: lesson.durationSeconds,
          videoUrl: null,
          videoProvider: null,
          posterUrl: null,
          body: null,
          isPreview: Boolean(lesson.isPreview),
          passingScore: 80,
          sortOrder: index + 1,
        })),
      ),
    ),
    certificates: ACADEMY_COURSES.map((course) => ({
      id: course.certificate.id,
      slug: course.certificate.slug,
      scope: 'course' as const,
      courseId: course.id,
      trackId: null,
      title: course.certificate.title,
      description: course.certificate.description,
    })),
    enrollments: [],
    progress: [],
    awards: [],
  })
}

describe('Molt Academy home', () => {
  it('uses the Academy breadcrumb at the top of the certificates page', () => {
    const Certificates = CertificatesRoute.options.component!
    render(<Certificates />)
    expect(screen.getByRole('heading', { level: 1, name: 'Certificates' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Academy' })).toHaveAttribute('href', '/academy')
    expect(screen.getByText('Certificates', { selector: '[aria-current="page"]' })).toBeInTheDocument()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    clearCachedUser()
    mockUseLoaderData.mockReturnValue({ home: homeFixture() })
  })

  it('lets a guest browse the catalog', () => {
    vi.mocked(authClient.useSession).mockReturnValue({ data: null, isPending: false } as any)
    const Page = Route.options.component!
    render(<Page />)
    expect(screen.getByRole('heading', { level: 1, name: 'Academy' })).toBeInTheDocument()
    expect(screen.queryByText('MOLT ACADEMY LOCKED')).not.toBeInTheDocument()
    expect(screen.getByText('Introduction to Ecdysis')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View certificates' })).toHaveAttribute('href', '/academy/certificates')
  })

  it('lets a member explore tracks, filter courses, and skip the certificates preview', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'user-1', name: 'Commander Craw' } },
      isPending: false,
    } as any)
    const Page = Route.options.component!
    render(<Page />)

    expect(screen.queryByText('MOLT ACADEMY LOCKED')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'First Shell' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Abyssal Systems' })).toBeInTheDocument()
    expect(screen.getByText('Introduction to Ecdysis')).toBeInTheDocument()
    expect(screen.getByText('Deep Benthic Systems')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
    expect(screen.getByText('Deep Benthic Systems')).toBeInTheDocument()
    expect(screen.queryByText('Introduction to Ecdysis')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'All levels' }))
    fireEvent.change(screen.getByPlaceholderText('Search by title, code, or instructor'), {
      target: { value: 'MOLT-104' },
    })
    expect(screen.getByText('The Chitinous Mind')).toBeInTheDocument()
    expect(screen.queryByText('Biomechanical Armor')).not.toBeInTheDocument()
    // Certificates live on their own tab, not repeated at the bottom of the catalog.
    expect(screen.queryByRole('heading', { name: 'Certificates' })).not.toBeInTheDocument()
  })

  it('shows one coming-soon panel instead of empty sections when nothing is published', () => {
    vi.mocked(authClient.useSession).mockReturnValue({
      data: { user: { id: 'user-1', name: 'Commander Craw' } },
      isPending: false,
    } as any)
    mockUseLoaderData.mockReturnValue({ home: EMPTY_ACADEMY_HOME })
    const Page = Route.options.component!
    render(<Page />)

    expect(screen.getByRole('heading', { name: ACADEMY_COPY.comingSoonTitle })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tracks' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Search by title, code, or instructor')).not.toBeInTheDocument()
    expect(screen.queryByText(ACADEMY_COPY.emptyCatalog)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Read the Codex/i })).toHaveAttribute('href', '/codex')
  })
})
