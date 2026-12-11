import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import apiClient, {
  getApiErrorMessage,
  SERVER_BASE,
} from "../../services/apiClient";
import { WalletBackButton } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const resolveAvatarSrc = (url) => {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }
  return SERVER_BASE ? `${SERVER_BASE}${url}` : url;
};

const PersonalInfo = () => {
  const { user, updateUser } = useAuth();

  const [fullName, setFullName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [mobile, setMobile] = useState(user?.mobile || "");
  const [dob, setDob] = useState("");
  const [address, setAddress] = useState("");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || "");
  const [localPreview, setLocalPreview] = useState("");

  const [loading, setLoading] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    apiClient
      .get("/profile", { signal: controller.signal })
      .then(({ data }) => {
        if (!active || !data?.data) return;
        const p = data.data;
        setFullName(p.fullName || "");
        setEmail(p.email || "");
        setMobile(p.mobile || "");
        setDob(p.dob || "");
        setAddress(p.address || "");
        setAvatarUrl(p.avatarUrl || "");
        updateUser({
          name: p.fullName,
          email: p.email,
          mobile: p.mobile,
          avatarUrl: p.avatarUrl || "",
          balance: p.balance,
        });
        setError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load profile details."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [updateUser]);

  const initials =
    fullName
      .split(" ")
      .filter(Boolean)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "ZU";

  const displayAvatar = localPreview || resolveAvatarSrc(avatarUrl);

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.type && !ALLOWED_MIME.has(file.type.toLowerCase())) {
      setError("Please select a valid JPG, PNG, WEBP, GIF, or AVIF image.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError("Profile photo must be smaller than 10 MB.");
      return;
    }

    setError("");
    setSuccess("");

    const reader = new FileReader();
    reader.onload = () => setLocalPreview(String(reader.result || ""));
    reader.readAsDataURL(file);

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("photo", file);

      const { data } = await apiClient.put("/profile", formData, {
        timeout: 30000,
      });
      const updated = data?.data;
      if (updated?.avatarUrl) {
        setAvatarUrl(updated.avatarUrl);
        setLocalPreview("");
        updateUser({ avatarUrl: updated.avatarUrl });
      }
      setSuccess(data?.message || "Profile photo updated.");
    } catch (err) {
      setLocalPreview("");
      setError(getApiErrorMessage(err, "Failed to upload profile photo."));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving || uploadingPhoto) return;

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { data } = await apiClient.put("/profile", {
        fullName: trimmedName,
        dob: dob.trim(),
        address: address.trim(),
      });
      const updated = data?.data;
      if (updated) {
        setFullName(updated.fullName || trimmedName);
        setDob(updated.dob ?? dob);
        setAddress(updated.address ?? address);
        if (updated.avatarUrl) setAvatarUrl(updated.avatarUrl);
        updateUser({
          name: updated.fullName || trimmedName,
          avatarUrl: updated.avatarUrl || avatarUrl,
        });
      }
      setSuccess(data?.message || "Personal information updated successfully.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to update personal information."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/account-settings" />
          <h1 className="wallet-center-title">Personal Information</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <div className="profile-avatar-lg-wrap">
            <div className="profile-avatar-circle">
              {displayAvatar ? (
                <img src={displayAvatar} alt={fullName || "Profile"} />
              ) : (
                initials
              )}
            </div>

            <label
              className="profile-cam-badge"
              aria-label="Change profile photo"
              style={uploadingPhoto ? { opacity: 0.65, pointerEvents: "none" } : undefined}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,image/gif,image/avif"
                style={{ display: "none" }}
                onChange={handlePhotoChange}
                disabled={uploadingPhoto}
              />
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 8H7L9 5H15L17 8H20C21.1 8 22 8.9 22 10V18C22 19.1 21.1 20 20 20H4C2.9 20 2 19.1 2 18V10C2 8.9 2.9 8 4 8Z"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <circle cx="12" cy="14" r="3" stroke="currentColor" strokeWidth="2" />
              </svg>
            </label>
          </div>

          <div className="profile-user-name">{fullName || "Zetto User"}</div>
          <div className="profile-user-meta">
            {uploadingPhoto
              ? "Uploading photo..."
              : "Tap camera icon to upload photo"}
          </div>
        </div>

        <form className="wallet-stack-gap" onSubmit={handleSave} noValidate>
          {error && <div className="auth-alert error">{error}</div>}
          {success && <div className="auth-alert success">{success}</div>}

          <section className="wallet-card wallet-card-padded wallet-stack-gap">
            <div className="auth-field">
              <label className="auth-label" htmlFor="pi-name">
                Full Name
              </label>
              <div className="soft-field-input-wrap">
                <input
                  id="pi-name"
                  type="text"
                  placeholder={loading ? "Loading..." : "Enter full name"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="pi-email">
                Email Address
              </label>
              <div className="soft-field-input-wrap readonly">
                <input
                  id="pi-email"
                  type="email"
                  value={email}
                  readOnly
                />
                <span className="bank-pill-verified">Verified</span>
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="pi-mobile">
                Mobile Number
              </label>
              <div className="soft-field-input-wrap readonly">
                <input
                  id="pi-mobile"
                  type="text"
                  value={mobile || "Not linked"}
                  readOnly
                />
              </div>
              <div
                className="profile-user-meta"
                style={{ fontSize: "0.7rem", marginTop: 5 }}
              >
                Registered mobile number cannot be changed directly.
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="pi-dob">
                Date of Birth
              </label>
              <div className="soft-field-input-wrap">
                <input
                  id="pi-dob"
                  type="text"
                  placeholder="e.g. 14 Aug 1996"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="pi-address">
                Residential Address
              </label>
              <textarea
                id="pi-address"
                className="soft-field-textarea"
                placeholder="Enter your residential address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                disabled={loading}
              />
            </div>
          </section>

          <button
            type="submit"
            className="wallet-btn-primary"
            style={{ borderRadius: 9999 }}
            disabled={loading || saving || uploadingPhoto}
          >
            {saving ? "Saving Changes..." : "Save Changes"}
          </button>
        </form>
      </main>
    </div>
  );
};

export default PersonalInfo;
