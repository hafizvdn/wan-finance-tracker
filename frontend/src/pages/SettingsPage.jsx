import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../components/ConfirmDialog';
import { useTheme } from '../contexts/ThemeContext';
import api from '../services/api';
import {
  getCategories,
  getCategoryRules,
  createCategory,
  updateCategory,
  deleteCategory,
  createCategoryRule,
  updateCategoryRule,
  deleteCategoryRule,
} from '../services/api';

export default function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState('backup'); // 'backup', 'categories', or 'appearance'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [restoreFile, setRestoreFile] = useState(null);
  const [showConfirmRestore, setShowConfirmRestore] = useState(false);

  // Categories state
  const [categories, setCategories] = useState([]);
  const [rules, setRules] = useState([]);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [categoryForm, setCategoryForm] = useState({
    category_name: '',
    description: '',
    color_code: '#CCCCCC',
    is_staff_related: false,
  });

  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [ruleForm, setRuleForm] = useState({
    keyword: '',
    priority: 50,
    category_id: '',
  });

  const [savingCategory, setSavingCategory] = useState(false);
  const [savingRule, setSavingRule] = useState(false);

  useEffect(() => {
    fetchData();
  }, [tab]);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);

      if (tab === 'backup') {
        const response = await api.get('/settings/info');
        setInfo(response.data);
      } else if (tab === 'categories') {
        const [catRes, rulesRes] = await Promise.all([
          getCategories(),
          getCategoryRules(),
        ]);
        setCategories(catRes.data || []);
        setRules(rulesRes.data || []);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load data');
      console.error('Settings fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  // ===== BACKUP/RESTORE HANDLERS =====
  const handleBackup = async () => {
    try {
      const response = await api.get('/settings/backup', {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `wan_advertising_backup_${new Date().toISOString().split('T')[0]}.db`
      );
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      setError(err.response?.data?.error || 'Backup failed');
    }
  };

  const handleRestoreClick = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!file.name.endsWith('.db')) {
        setError('Only .db files are allowed');
        e.target.value = '';
        return;
      }
      setRestoreFile(file);
      setShowConfirmRestore(true);
    }
  };

  const handleRestoreConfirm = async () => {
    if (!restoreFile) return;
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64 = e.target.result.split(',')[1];
          await api.post('/settings/restore', {
            data: base64,
          });
          setShowConfirmRestore(false);
          setRestoreFile(null);
          await fetchData();
          setError(null);
          alert(t('settings.restore_success') || 'Database restored successfully!');
        } catch (err) {
          setError(err.response?.data?.error || 'Restore failed');
        }
      };
      reader.readAsDataURL(restoreFile);
    } catch (err) {
      setError(err.message || 'Failed to process backup file');
    }
  };

  // ===== CATEGORY HANDLERS =====
  const openCategoryForm = (category = null) => {
    if (category) {
      setEditingCategory(category);
      setCategoryForm({
        category_name: category.category_name,
        description: category.description || '',
        color_code: category.color_code || '#CCCCCC',
        is_staff_related: category.is_staff_related ? true : false,
      });
    } else {
      setEditingCategory(null);
      setCategoryForm({
        category_name: '',
        description: '',
        color_code: '#CCCCCC',
        is_staff_related: false,
      });
    }
    setShowCategoryForm(true);
  };

  const handleSaveCategory = async () => {
    if (!categoryForm.category_name.trim()) {
      setError(t('common.error') + ': ' + t('settings.categoryName') + ' required');
      return;
    }

    setSavingCategory(true);
    try {
      if (editingCategory) {
        await updateCategory(editingCategory.id, categoryForm);
      } else {
        await createCategory(categoryForm);
      }
      setShowCategoryForm(false);
      await fetchData();
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save category');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (id) => {
    try {
      await deleteCategory(id);
      await fetchData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete category');
    }
  };

  // ===== RULE HANDLERS =====
  const openRuleForm = (rule = null) => {
    if (rule) {
      setEditingRule(rule);
      setRuleForm({
        keyword: rule.keyword,
        priority: rule.priority,
        category_id: rule.category_id,
      });
    } else {
      setEditingRule(null);
      setRuleForm({
        keyword: '',
        priority: 50,
        category_id: categories.length > 0 ? categories[0].id : '',
      });
    }
    setShowRuleForm(true);
  };

  const handleSaveRule = async () => {
    if (!ruleForm.keyword.trim() || !ruleForm.category_id) {
      setError(t('common.error') + ': All fields required');
      return;
    }

    setSavingRule(true);
    try {
      if (editingRule) {
        await updateCategoryRule(editingRule.id, ruleForm);
      } else {
        await createCategoryRule(ruleForm);
      }
      setShowRuleForm(false);
      await fetchData();
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save rule');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id) => {
    try {
      await deleteCategoryRule(id);
      await fetchData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete rule');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-on-surface-variant">{t('common.loading')}</div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold mb-8 text-on-surface">
        {t('nav.settings')}
      </h1>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded text-red-700">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-4 mb-6 border-b border-outline-variant">
        <button
          onClick={() => setTab('backup')}
          className={`px-4 py-2 font-semibold transition ${
            tab === 'backup'
              ? 'text-blue-600 border-b-2 border-blue-600'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {t('settings.backup_restore')}
        </button>
        <button
          onClick={() => setTab('categories')}
          className={`px-4 py-2 font-semibold transition ${
            tab === 'categories'
              ? 'text-blue-600 border-b-2 border-blue-600'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {t('settings.categories')}
        </button>
        <button
          onClick={() => setTab('appearance')}
          className={`px-4 py-2 font-semibold transition ${
            tab === 'appearance'
              ? 'text-blue-600 border-b-2 border-blue-600'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {t('settings.appearance')}
        </button>
      </div>

      {/* BACKUP & RESTORE TAB */}
      {tab === 'backup' && (
        <div className="space-y-6">
          {/* Database Info Card */}
          <div className="bg-surface-bright rounded-lg shadow p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4 text-on-surface">
              {t('settings.database_info')}
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{t('settings.db_path')}:</span>
                <span className="text-on-surface font-mono text-sm">
                  {info?.database?.path}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{t('settings.db_size')}:</span>
                <span className="text-on-surface">
                  {info?.database?.sizeFormatted}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{t('settings.last_modified')}:</span>
                <span className="text-on-surface">
                  {info?.database?.lastModified
                    ? new Date(info.database.lastModified).toLocaleDateString()
                    : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Records Count Card */}
          <div className="bg-surface-bright rounded-lg shadow p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4 text-on-surface">
              {t('settings.records_count')}
            </h2>
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-600">
                  {info?.records?.transactions}
                </div>
                <div className="text-sm text-on-surface-variant">
                  {t('common.transactions')}
                </div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-green-600">
                  {info?.records?.staff}
                </div>
                <div className="text-sm text-on-surface-variant">{t('common.staff')}</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-purple-600">
                  {info?.records?.statements}
                </div>
                <div className="text-sm text-on-surface-variant">
                  {t('common.statements')}
                </div>
              </div>
            </div>
          </div>

          {/* Backup & Restore Card */}
          <div className="bg-surface-bright rounded-lg shadow p-6 mb-6">
            <h2 className="text-xl font-semibold mb-4 text-on-surface">
              {t('settings.backup_restore')}
            </h2>
            <div className="space-y-4">
              <div>
                <p className="text-sm text-on-surface-variant mb-3">
                  {t('settings.backup_desc')}
                </p>
                <button
                  onClick={handleBackup}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                >
                  {t('settings.backup_button')}
                </button>
              </div>
              <div className="border-t pt-4">
                <p className="text-sm text-on-surface-variant mb-3">
                  {t('settings.restore_desc')}
                </p>
                <label className="inline-block">
                  <input
                    type="file"
                    accept=".db"
                    onChange={handleRestoreClick}
                    className="hidden"
                  />
                  <span className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition cursor-pointer inline-block">
                    {t('settings.restore_button')}
                  </span>
                </label>
                {restoreFile && (
                  <span className="ml-3 text-sm text-on-surface-variant">
                    {restoreFile.name}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* App Info Card */}
          <div className="bg-surface-bright rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold mb-4 text-on-surface">
              {t('settings.app_info')}
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{t('settings.version')}:</span>
                <span className="text-on-surface">{info?.app?.version}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Node Version:</span>
                <span className="text-on-surface">{info?.app?.nodeVersion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">{t('settings.timestamp')}:</span>
                <span className="text-on-surface text-sm">
                  {info?.app?.timestamp
                    ? new Date(info.app.timestamp).toLocaleString()
                    : 'N/A'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CATEGORIES TAB */}
      {tab === 'categories' && (
        <div className="space-y-6">
          {/* Categories Section */}
          <div className="bg-surface-bright rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold text-on-surface">
                {t('settings.categories')}
              </h2>
              <button
                onClick={() => openCategoryForm()}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
              >
                {t('settings.addCategory')}
              </button>
            </div>

            {categories.length === 0 ? (
              <p className="text-on-surface-variant">{t('common.noRecords')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-container-low border-b">
                    <tr>
                      <th className="px-4 py-2 text-left">{t('settings.categoryName')}</th>
                      <th className="px-4 py-2 text-left">{t('settings.color')}</th>
                      <th className="px-4 py-2 text-center">{t('settings.rulesCount')}</th>
                      <th className="px-4 py-2 text-left">{t('settings.staffType')}</th>
                      <th className="px-4 py-2 text-left">{t('settings.active')}</th>
                      <th className="px-4 py-2 text-center">{t('settings.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((cat) => (
                      <tr key={cat.id} className="border-b hover:bg-surface-container-low">
                        <td className="px-4 py-2 font-medium">{cat.category_name}</td>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-6 h-6 rounded border"
                              style={{ backgroundColor: cat.color_code }}
                            />
                            <code className="text-xs">{cat.color_code}</code>
                          </div>
                        </td>
                        <td className="px-4 py-2 text-center">{cat.rules_count || 0}</td>
                        <td className="px-4 py-2">
                          {cat.is_staff_related ? '✓' : '—'}
                        </td>
                        <td className="px-4 py-2">
                          {cat.is_active ? (
                            <span className="text-green-600">Active</span>
                          ) : (
                            <span className="text-on-surface-variant">Inactive</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-center space-x-2">
                          <button
                            onClick={() => openCategoryForm(cat)}
                            className="text-blue-600 hover:text-blue-800 text-xs"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="text-red-600 hover:text-red-800 text-xs"
                          >
                            {t('common.delete')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Rules Section */}
          <div className="bg-surface-bright rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold text-on-surface">
                {t('settings.rules')}
              </h2>
              <button
                onClick={() => openRuleForm()}
                disabled={categories.length === 0}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition disabled:opacity-50"
              >
                {t('settings.addRule')}
              </button>
            </div>

            {rules.length === 0 ? (
              <p className="text-on-surface-variant">{t('settings.noRules')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-container-low border-b">
                    <tr>
                      <th className="px-4 py-2 text-left">{t('settings.keyword')}</th>
                      <th className="px-4 py-2 text-left">{t('common.categories')}</th>
                      <th className="px-4 py-2 text-center">{t('settings.priority')}</th>
                      <th className="px-4 py-2 text-center">{t('settings.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((rule) => (
                      <tr key={rule.id} className="border-b hover:bg-surface-container-low">
                        <td className="px-4 py-2 font-mono text-xs">{rule.keyword}</td>
                        <td className="px-4 py-2">{rule.category_name}</td>
                        <td className="px-4 py-2 text-center">{rule.priority}</td>
                        <td className="px-4 py-2 text-center space-x-2">
                          <button
                            onClick={() => openRuleForm(rule)}
                            className="text-blue-600 hover:text-blue-800 text-xs"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            onClick={() => handleDeleteRule(rule.id)}
                            className="text-red-600 hover:text-red-800 text-xs"
                          >
                            {t('common.delete')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* APPEARANCE TAB */}
      {tab === 'appearance' && (
        <div className="max-w-sm">
          <div className="card">
            <p className="text-headline-sm font-headline text-on-surface mb-1">
              {t('settings.theme')}
            </p>
            <p className="text-body-md text-on-surface-variant mb-4">
              {t('settings.themeDesc')}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'light', label: t('settings.themeLight'), icon: '☀️' },
                { key: 'system', label: t('settings.themeSystem'), icon: '💻' },
                { key: 'dark', label: t('settings.themeDark'), icon: '🌙' },
              ].map(({ key, label, icon }) => (
                <button
                  key={key}
                  onClick={() => setTheme(key)}
                  className={`flex flex-col items-center gap-2 py-4 border-2 transition-all
                    ${theme === key
                      ? 'border-primary bg-primary-container/20 shadow-brutal-sm text-on-primary-container'
                      : 'border-outline text-on-surface-variant hover:border-on-surface hover:bg-surface-container-low'
                    }`}
                >
                  <span className="text-xl">{icon}</span>
                  <span className="text-label-bold font-semibold">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Category Form Modal */}
      {showCategoryForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-surface-bright rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">
              {editingCategory ? t('settings.editCategory') : t('settings.addCategory')}
            </h3>
            <div className="space-y-4">
              <input
                type="text"
                placeholder={t('settings.categoryName')}
                value={categoryForm.category_name}
                onChange={(e) =>
                  setCategoryForm({ ...categoryForm, category_name: e.target.value })
                }
                className="w-full px-3 py-2 border border-outline rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder={t('settings.description')}
                value={categoryForm.description}
                onChange={(e) =>
                  setCategoryForm({ ...categoryForm, description: e.target.value })
                }
                className="w-full px-3 py-2 border border-outline rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex gap-2 items-center">
                <input
                  type="color"
                  value={categoryForm.color_code}
                  onChange={(e) =>
                    setCategoryForm({ ...categoryForm, color_code: e.target.value })
                  }
                  className="w-12 h-10 cursor-pointer rounded border border-outline"
                />
                <input
                  type="text"
                  value={categoryForm.color_code}
                  onChange={(e) =>
                    setCategoryForm({ ...categoryForm, color_code: e.target.value })
                  }
                  placeholder="#CCCCCC"
                  className="flex-1 px-3 py-2 border border-outline rounded focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                />
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={categoryForm.is_staff_related}
                  onChange={(e) =>
                    setCategoryForm({
                      ...categoryForm,
                      is_staff_related: e.target.checked,
                    })
                  }
                  className="rounded"
                />
                <span className="text-sm">{t('settings.staffType')}</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowCategoryForm(false)}
                className="px-4 py-2 border border-outline rounded hover:bg-surface-container-low"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleSaveCategory}
                disabled={savingCategory}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {savingCategory ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rule Form Modal */}
      {showRuleForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-surface-bright rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">
              {editingRule ? t('settings.editRule') : t('settings.addRule')}
            </h3>
            <div className="space-y-4">
              <input
                type="text"
                placeholder={t('settings.keyword')}
                value={ruleForm.keyword}
                onChange={(e) =>
                  setRuleForm({
                    ...ruleForm,
                    keyword: e.target.value.toUpperCase(),
                  })
                }
                className="w-full px-3 py-2 border border-outline rounded focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              <select
                value={ruleForm.category_id}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, category_id: parseInt(e.target.value) })
                }
                className="w-full px-3 py-2 border border-outline rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{t('common.selectCategory')}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.category_name}
                  </option>
                ))}
              </select>
              <div>
                <label className="text-sm text-on-surface-variant block mb-2">
                  {t('settings.priority')}: {ruleForm.priority}
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={ruleForm.priority}
                  onChange={(e) =>
                    setRuleForm({ ...ruleForm, priority: parseInt(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowRuleForm(false)}
                className="px-4 py-2 border border-outline rounded hover:bg-surface-container-low"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleSaveRule}
                disabled={savingRule}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {savingRule ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showConfirmRestore}
        title={t('settings.confirm_restore_title')}
        message={t('settings.confirm_restore_message')}
        confirmText={t('common.restore')}
        cancelText={t('common.cancel')}
        onConfirm={handleRestoreConfirm}
        onCancel={() => {
          setShowConfirmRestore(false);
          setRestoreFile(null);
        }}
        isDangerous={true}
      />
    </div>
  );
}
