import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import {
    PostSkeleton,
    ListRowSkeleton,
    LeaderboardRowSkeleton,
    CardGridSkeleton,
    ProfileSkeleton,
    DashboardSkeleton,
} from './Skeletons';

describe('Skeleton Components', () => {
    it('renders PostSkeleton without crashing', () => {
        const { container } = render(<PostSkeleton />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThan(0);
    });

    it('renders ListRowSkeleton without crashing', () => {
        const { container } = render(<ListRowSkeleton />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThan(0);
    });

    it('renders LeaderboardRowSkeleton without crashing', () => {
        const { container } = render(<LeaderboardRowSkeleton />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThan(0);
    });

    it('renders CardGridSkeleton with requested count', () => {
        const { container } = render(<CardGridSkeleton count={4} />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThanOrEqual(4);
    });

    it('renders ProfileSkeleton without crashing', () => {
        const { container } = render(<ProfileSkeleton />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThan(0);
    });

    it('renders DashboardSkeleton without crashing', () => {
        const { container } = render(<DashboardSkeleton />);
        const skeletons = container.querySelectorAll('.MuiSkeleton-root');
        expect(skeletons.length).toBeGreaterThan(0);
    });
});
