/**
 * Logic for dashboard user info retrieval and common layout operations.
 */

// Retrieve details of the currently logged-in account
async function fetchUserProfile() {
    try {
        const response = await fetch('/api/me');
        if (response.ok) {
            const data = await response.json();
            if (data.loggedIn) {
                return data.user;
            }
        }
    } catch (err) {
        console.error('Error fetching profile details:', err);
    }
    return null;
}

// Log out regular user or admin
async function handleLogout() {
    try {
        const response = await fetch('/api/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        if (response.ok) {
            const data = await response.json();
            return data.success;
        }
    } catch (err) {
        console.error('Error logging out:', err);
    }
    return false;
}
