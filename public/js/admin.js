/**
 * Administrator dashboard user-management actions.
 */

let allUsers = [];
let activeFilter = 'all';
let searchQuery = '';

async function initAdminDashboard() {
    setupFilters();
    setupSearch();
    await fetchUsers();
    
    // Fetch and bind Auto-Approve switch
    await fetchSettings();
    document.getElementById('auto-approve-toggle').addEventListener('change', handleAutoApproveToggle);
    
    // Announcements stream & bindings
    const sse = new EventSource('/api/announcements/stream');
    sse.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            
            // Handle Init (gives us all current state)
            if (data.type === 'init') {
                if (data.announcement) updateAdminAnnouncement(data.announcement);
                if (data.estimates) updateAdminEstimates(data.estimates, data.secondsLeft);
                if (data.freeForAll) updateAdminFFA(data.freeForAll, data.ffaSecondsLeft);
                return;
            }

            // Handle specific updates
            if (data.type === 'announcement' || (data.announcement && !data.type)) {
                updateAdminAnnouncement(data.announcement);
            } else if (data.type === 'estimates') {
                updateAdminEstimates(data.estimates, data.secondsLeft);
            } else if (data.type === 'freeForAll') {
                updateAdminFFA(data.messages, data.secondsLeft);
            }
        } catch (err) {
            console.error('SSE Error in admin panel:', err);
        }
    };
    
    document.getElementById('announcement-form').addEventListener('submit', postAnnouncementAdmin);
    document.getElementById('clear-announcement-btn').addEventListener('click', clearAnnouncementAdmin);
    document.getElementById('admin-clear-estimates-btn').addEventListener('click', clearEstimatesAdmin);
    document.getElementById('admin-clear-ffa-btn').addEventListener('click', clearFFAAdmin);
    document.getElementById('edit-user-form').addEventListener('submit', submitEditUser);
}

function updateAdminAnnouncement(ann) {
    const displayEl = document.getElementById('active-announcement-display');
    const metaEl = document.getElementById('active-announcement-meta');
    if (displayEl && metaEl) {
        displayEl.textContent = ann.content;
        const dateStr = new Date(ann.createdAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        metaEl.textContent = `(Posted by: ${ann.username} on ${dateStr})`;
    }
}

function updateAdminEstimates(estimates, secondsLeft) {
    const countEl = document.getElementById('admin-estimates-count');
    const timerEl = document.getElementById('admin-estimates-timer');
    if (countEl) countEl.textContent = estimates ? estimates.length : 0;
    if (timerEl && secondsLeft !== undefined) {
        const mins = Math.floor(secondsLeft / 60);
        const secs = secondsLeft % 60;
        timerEl.textContent = `${mins}m ${secs.toString().padStart(2, '0')}s`;
    }
}

function updateAdminFFA(messages, secondsLeft) {
    const countEl = document.getElementById('admin-ffa-count');
    const timerEl = document.getElementById('admin-ffa-timer');
    if (countEl) countEl.textContent = messages ? messages.length : 0;
    if (timerEl && secondsLeft !== undefined) {
        const mins = Math.floor(secondsLeft / 60);
        const secs = secondsLeft % 60;
        timerEl.textContent = `${mins}m ${secs.toString().padStart(2, '0')}s`;
    }
}

async function fetchUsers() {
    try {
        const response = await fetch('/api/admin/users');
        const data = await response.json();
        
        if (response.ok && data.success) {
            allUsers = data.users;
            updateStats();
            renderTable();
        } else {
            showToast(data.message || 'Failed to fetch users list.', 'error');
        }
    } catch (err) {
        console.error('Error fetching users:', err);
        showToast('Network error loading users data.', 'error');
    }
}

function updateStats() {
    const stats = {
        total: allUsers.length,
        pending: allUsers.filter(u => u.status === 'pending').length,
        approved: allUsers.filter(u => u.status === 'approved').length,
        rejected: allUsers.filter(u => u.status === 'rejected').length
    };

    document.getElementById('stat-total').textContent = stats.total;
    document.getElementById('stat-pending').textContent = stats.pending;
    document.getElementById('stat-approved').textContent = stats.approved;
    document.getElementById('stat-rejected').textContent = stats.rejected;
}

function setupFilters() {
    const filterButtons = document.querySelectorAll('.filter-btn');
    filterButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeFilter = btn.getAttribute('data-filter');
            renderTable();
        });
    });
}

function setupSearch() {
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        renderTable();
    });
}

function renderTable() {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    // Filter and search users
    const filteredUsers = allUsers.filter(user => {
        // Apply status filter
        if (activeFilter !== 'all' && user.status !== activeFilter) {
            return false;
        }
        // Apply search query
        if (searchQuery) {
            return user.username.toLowerCase().includes(searchQuery);
        }
        return true;
    });

    if (filteredUsers.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">
                    <i>🔍</i>
                    <p>No matching users found.</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filteredUsers.map(user => {
        const dateFormatted = new Date(user.createdAt).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        let actionButtons = '';
        if (user.status === 'pending') {
            actionButtons = `
                <button class="btn btn-success btn-sm btn-action" onclick="updateStatus('${user.id}', 'approved')">Approve</button>
                <button class="btn btn-danger btn-sm btn-action" onclick="updateStatus('${user.id}', 'rejected')">Reject</button>
            `;
        } else if (user.status === 'approved') {
            actionButtons = `
                <button class="btn btn-danger btn-sm btn-action" onclick="updateStatus('${user.id}', 'rejected')">Reject</button>
            `;
        } else if (user.status === 'rejected') {
            actionButtons = `
                <button class="btn btn-success btn-sm btn-action" onclick="updateStatus('${user.id}', 'approved')">Approve</button>
            `;
        }

        // Add Edit and Delete buttons for all states
        actionButtons += `
            <button class="btn btn-secondary btn-sm btn-action" style="border-color: #cbd5e1; color: var(--text-secondary);" onclick="openEditUserModal('${user.id}')">Edit</button>
            <button class="btn btn-secondary btn-sm btn-action" style="border-color: rgba(239, 68, 68, 0.4); color: #fca5a5;" onclick="confirmDeleteUser('${user.id}', '${user.username}')">Delete</button>
        `;

        const profilePicHtml = user.profilePic 
            ? `<img src="${user.profilePic}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 1px solid #cbd5e1;">`
            : `<div style="width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #e2e8f0; font-size: 0.8rem; font-weight: bold; color: #64748b; border: 1px solid #cbd5e1;">${user.username.substring(0, 2).toUpperCase()}</div>`;

        return `
            <tr>
                <td>
                    <div style="display: flex; align-items: center; gap: 0.75rem;">
                        ${profilePicHtml}
                        <span style="font-weight: 500;">${escapeHtml(user.username)}</span>
                    </div>
                </td>
                <td style="color: var(--text-muted); font-size: 0.85rem;">${dateFormatted}</td>
                <td>
                    <span class="badge badge-${user.status}">${user.status}</span>
                </td>
                <td>
                    <div class="actions-cell" style="justify-content: flex-end;">
                        ${actionButtons}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function updateStatus(userId, status) {
    try {
        const response = await fetch('/api/admin/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, status })
        });
        const data = await response.json();

        if (response.ok && data.success) {
            showToast(data.message, 'success');
            // Refresh local state and render
            const userIndex = allUsers.findIndex(u => u.id === userId);
            if (userIndex !== -1) {
                allUsers[userIndex].status = status;
                updateStats();
                renderTable();
            }
        } else {
            showToast(data.message || 'Operation failed.', 'error');
        }
    } catch (err) {
        console.error('Error changing status:', err);
        showToast('Network error during operation.', 'error');
    }
}

function confirmDeleteUser(userId, username) {
    if (confirm(`Are you sure you want to permanently delete the user "${username}"?`)) {
        deleteUser(userId);
    }
}

async function deleteUser(userId) {
    try {
        const response = await fetch('/api/admin/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId })
        });
        const data = await response.json();

        if (response.ok && data.success) {
            showToast(data.message, 'success');
            // Remove user from local state and update UI
            allUsers = allUsers.filter(u => u.id !== userId);
            updateStats();
            renderTable();
        } else {
            showToast(data.message || 'Deletion failed.', 'error');
        }
    } catch (err) {
        console.error('Error deleting user:', err);
        showToast('Network error during deletion.', 'error');
    }
}

function openEditUserModal(userId) {
    const user = allUsers.find(u => u.id === userId);
    if (!user) return;
    
    document.getElementById('edit-user-id').value = user.id;
    document.getElementById('edit-user-username').value = user.username;
    document.getElementById('edit-user-pic').value = user.profilePic || '';
    document.getElementById('edit-user-pin').value = '';
    
    document.getElementById('edit-user-modal').style.display = 'flex';
}

async function submitEditUser(e) {
    e.preventDefault();
    const userId = document.getElementById('edit-user-id').value;
    const username = document.getElementById('edit-user-username').value.trim();
    const password = document.getElementById('edit-user-pin').value;
    const profilePic = document.getElementById('edit-user-pic').value.trim();
    
    if (!username) {
        showToast('Username is required.', 'error');
        return;
    }
    
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    
    try {
        const response = await fetch('/api/admin/edit-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, username, password, profilePic })
        });
        const data = await response.json();
        
        if (response.ok && data.success) {
            showToast(data.message, 'success');
            closeEditModal();
            await fetchUsers(); // refresh the table
        } else {
            showToast(data.message || 'Edit failed.', 'error');
        }
    } catch (err) {
        console.error('Error editing user:', err);
        showToast('Network error during edit.', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Save Changes';
    }
}

async function loadAnnouncementsAdmin() {
    const displayEl = document.getElementById('active-announcement-display');
    const metaEl = document.getElementById('active-announcement-meta');
    if (!displayEl || !metaEl) return;

    try {
        const response = await fetch('/api/announcements');
        const data = await response.json();

        if (response.ok && data.success) {
            const ann = data.announcement;
            displayEl.textContent = ann.content;
            
            const dateStr = new Date(ann.createdAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            metaEl.textContent = `Posted by: ${ann.username} on ${dateStr}`;
        } else {
            displayEl.textContent = 'Error loading announcement.';
        }
    } catch (err) {
        console.error('Error loading announcement:', err);
        displayEl.textContent = 'Connection error loading announcement.';
    }
}

async function postAnnouncementAdmin(e) {
    e.preventDefault();
    const contentInput = document.getElementById('announcement-content');
    const submitBtn = document.getElementById('post-announcement-btn');
    const content = contentInput.value;

    if (!content.trim()) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Updating...';

    try {
        const response = await fetch('/api/announcements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content })
        });
        const data = await response.json();

        if (response.ok && data.success) {
            contentInput.value = '';
            showToast('Announcement updated!', 'success');
            await loadAnnouncementsAdmin();
        } else {
            showToast(data.message || 'Failed to update announcement.', 'error');
        }
    } catch (err) {
        console.error('Error updating announcement:', err);
        showToast('Connection error updating announcement.', 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Update Announcement';
    }
}

async function clearAnnouncementAdmin() {
    if (!confirm('Are you sure you want to clear the active announcement?')) return;
    
    try {
        const response = await fetch('/api/admin/announcements/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json();

        if (response.ok && data.success) {
            showToast('Announcement cleared.', 'success');
            await loadAnnouncementsAdmin();
        } else {
            showToast(data.message || 'Failed to clear announcement.', 'error');
        }
    } catch (err) {
        console.error('Error clearing announcement:', err);
        showToast('Connection error clearing announcement.', 'error');
    }
}

async function fetchSettings() {
    try {
        const response = await fetch('/api/admin/settings');
        const data = await response.json();
        if (response.ok && data.success) {
            const toggle = document.getElementById('auto-approve-toggle');
            const label = document.getElementById('auto-approve-toggle-label');
            toggle.checked = data.settings.autoApprove;
            label.textContent = data.settings.autoApprove ? 'Enabled' : 'Disabled';
        }
    } catch (err) {
        console.error('Error fetching settings:', err);
    }
}

async function handleAutoApproveToggle(e) {
    const checked = e.target.checked;
    const label = document.getElementById('auto-approve-toggle-label');
    label.textContent = checked ? 'Enabled' : 'Disabled';
    
    try {
        const response = await fetch('/api/admin/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ autoApprove: checked })
        });
        const data = await response.json();
        if (response.ok && data.success) {
            showToast(`Auto-approve ${checked ? 'enabled' : 'disabled'}!`, 'success');
        } else {
            showToast(data.message || 'Failed to update setting.', 'error');
            // Revert UI
            e.target.checked = !checked;
            label.textContent = !checked ? 'Enabled' : 'Disabled';
        }
    } catch (err) {
        console.error('Error toggling auto-approve:', err);
        showToast('Connection error updating setting.', 'error');
        // Revert UI
        e.target.checked = !checked;
        label.textContent = !checked ? 'Enabled' : 'Disabled';
    }
}

async function clearEstimatesAdmin() {
    if (!confirm('Are you sure you want to clear ALL guesses?')) return;
    
    try {
        const response = await fetch('/api/admin/estimates/clear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json();
        if (response.ok && data.success) {
            showToast('All guesses cleared.', 'success');
        } else {
            showToast(data.message || 'Failed to clear guesses.', 'error');
        }
    } catch (err) {
        console.error('Error clearing guesses:', err);
        showToast('Connection error clearing guesses.', 'error');
    }
}

async function clearFFAAdmin() {
    if (!confirm('Are you sure you want to clear ALL Free For All messages?')) return;
    
    try {
        const response = await fetch('/api/admin/ffa/clear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json();
        if (response.ok && data.success) {
            showToast('Free For All cleared.', 'success');
        } else {
            showToast(data.message || 'Failed to clear Free For All.', 'error');
        }
    } catch (err) {
        console.error('Error clearing Free For All:', err);
        showToast('Connection error clearing Free For All.', 'error');
    }
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.innerText = str;
    return div.innerHTML;
}
