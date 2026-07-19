/**
 * Shared authentication and utility functions for User/Admin flows.
 */

// Show toast notification
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '❌';
    if (type === 'warning') icon = '⚠️';

    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
    container.appendChild(toast);

    // Trigger reflow for slide animation
    setTimeout(() => {
        toast.classList.add('show');
    }, 10);

    // Auto remove toast
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 4000);
}

// Check session to automatically redirect from login pages
async function checkSessionAndRedirect(role, redirectPath) {
    try {
        const response = await fetch('/api/me');
        if (response.ok) {
            const data = await response.json();
            if (data.loggedIn && data.role === role) {
                // If checking user, verify status is approved
                if (role === 'user' && data.user.status !== 'approved') {
                    return; // Let user log in or see their pending state
                }
                window.location.href = redirectPath;
            }
        }
    } catch (err) {
        console.error('Failed to verify session:', err);
    }
}

// Protect pages from unauthenticated access
async function protectPage(requiredRole, redirectPath) {
    try {
        const response = await fetch('/api/me');
        const data = await response.json();

        if (!data.loggedIn || data.role !== requiredRole) {
            window.location.href = redirectPath;
            return;
        }

        // If regular user, double check approval status
        if (requiredRole === 'user' && data.user.status !== 'approved') {
            window.location.href = '/';
        }
    } catch (err) {
        console.error('Failed to verify protection status:', err);
        window.location.href = redirectPath;
    }
}
