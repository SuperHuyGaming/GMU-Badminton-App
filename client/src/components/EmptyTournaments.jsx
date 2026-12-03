import PropTypes from 'prop-types';
import EmptyState from './EmptyState';

export default function EmptyTournaments({ onResetFilters, onSubmitDiscovery }) {
    return (
        <EmptyState
            type="no-tournaments"
            actionLabel={onResetFilters ? 'Clear filters' : undefined}
            onAction={onResetFilters}
            secondaryActionLabel={onSubmitDiscovery ? 'Submit tournament' : undefined}
            onSecondaryAction={onSubmitDiscovery}
            sx={{ mt: 2 }}
        />
    );
}

EmptyTournaments.propTypes = {
    onResetFilters: PropTypes.func,
    onSubmitDiscovery: PropTypes.func
};
