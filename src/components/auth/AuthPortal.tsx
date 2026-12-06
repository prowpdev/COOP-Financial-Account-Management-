import React, { useEffect,useState } from "react";
import axios from "axios"
import {
  X,
  ShieldCheck,
  User,
  Users,
  Lock,
  Mail,
  Building2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Sprout,
  Briefcase,
  ChevronRight,
  Sparkles,
  Phone,
  MapPin,
  Calendar,
  Layers,
  KeyRound,
  FileCheck,
  Sun,
  Moon,
} from "lucide-react";
import { api } from "../../services/api";
import { AuthSession } from "../../types";
import { profile } from "console";

const apiEndpoint = import.meta.env.VITE_API_BASE_URL;
interface AuthPortalProps {
  onSuccess: (session: AuthSession) => void;
  initialMode?: "staff" | "member";
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  onSuccess,
  initialMode = "staff",
  theme = "dark",
  onToggleTheme,
}) => {
  const [activePortal, setActivePortal] = useState<"staff" | "member">(
    initialMode,
  );
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Staff Login fields
  const [staffIdentifier, setStaffIdentifier] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRegPasswordConfirm, setStaffRegPasswordConfirm] = useState("");

  // Staff Register fields
  const [staffFullName, setStaffFullName] = useState("");
  const [staffRegUsername, setStaffRegUsername] = useState("");
  const [staffRegEmail, setStaffRegEmail] = useState("");
  const [staffRegPassword, setStaffRegPassword] = useState("");
  const [staffRegRoleId, setStaffRegRoleId] = useState("role_admin");
  const [staffRegBranchId , setStaffBranchId] = useState("");
  const [staffRegCoopId , setStaffRegCoopId] = useState("");
  const [branchId,setBranchId] = useState("");

  // Member Login fields
  const [memberIdentifier, setMemberIdentifier] = useState("");
  const [memberPassword, setMemberPassword] = useState("");

  // Member Register fields
  const [memFirstName, setMemFirstName] = useState("");
  const [memMiddleName, setMemMiddleName] = useState("");
  const [memLastName, setMemLastName] = useState("");
  const [memGender, setMemGender] = useState("Male");
  const [memBirthdate, setMemBirthdate] = useState("");
  const [memPhone, setMemPhone] = useState("");
  const [memEmail, setMemEmail] = useState("");
  const [memAddress, setMemAddress] = useState("");
  const memBranchId = "branch_tar";
  const [memTypeId, setMemTypeId] = useState("mt_regular");
  const [memFarmHectares, setMemFarmHectares] = useState("");
  const [memPrimaryCrop, setMemPrimaryCrop] = useState("");
  const [memPassword, setMemPassword] = useState("");
  const [branches,setBranches] = useState([]);
  const [branchForm, isBranchFormOpen] = useState(true);
  const [branchFormResponse, setBranchFormResponse] = useState(false);
  const [branchFormResponseMessage, setBranchFormResponseMessage] = useState("");
  const [newBranch, setNewBranch] = useState({
    code: "",
    coop_id: "",
    name: "",
    address: "",
    phone: "",
    manager_name: "",
  });
  const registerBranch = () => {
    isBranchFormOpen(true);
  };

 const LoadBranches = async () => {
  // const res = await axios.get(`${apiEndpoint}public/branches`);
  const res = await api.getPublicBranches();
  return res.data;
};


useEffect(() => {
  const fetchBranches = async () => {
    try {
      const response = await LoadBranches();
      setBranches(response);
      loadCooperatives()
    } catch (error) {
      console.error('Failed to load branches:', error);
    }
  };

  fetchBranches();
}, []);
const [newCooperative, setNewCooperative] = useState({
  name: "",
  coop_type: "",
  cda_registration_no: "",
  tax_identification_no: "",
  contact_email: "",
  contact_phone: "",
  address: "",
  fiscal_year_start: "01-01",
  base_currency: "PHP",
});
const [filteredBranches,setFilteredBranches] = useState(branches);

const handleCoopChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
  const coopId = e.target.value;
  const response = await LoadBranches();
  setBranches(response);
  const availableBranches = branches.filter(
    (branch: any) => branch.coop_id === coopId
  );
  setFilteredBranches(availableBranches);
  setStaffRegCoopId(coopId)
  
};
const handleCreateCoop = async (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();

  setIsLoading(true);
  setErrorMessage("");
  setBranchFormResponse(false);
  setBranchFormResponseMessage("");

try {
  // const res = await axios.post(`${apiEndpoint}public/cooperative/create`,newCooperative);
  const res = await api.CreateCoop(newCooperative);
  // console.log(res);
  // return;
  

  if (res.success) {
    setBranchFormResponse(true);
    setBranchFormResponseMessage(
      res.message || "Cooperative created successfully."
    );

    setErrorMessage("");

    setNewCooperative({
      name: "",
      coop_type: "",
      cda_registration_no: "",
      tax_identification_no: "",
      contact_email: "",
      contact_phone: "",
      address: "",
      fiscal_year_start: "01-01",
      base_currency: "PHP",
    });
  } else {
    setBranchFormResponse(false);
    setBranchFormResponseMessage("");

    setErrorMessage(
      res.data.error ||
        res.data.message ||
        "Failed to create cooperative."
    );
  }
} catch (err: any) {
  setBranchFormResponse(false);
  setBranchFormResponseMessage("");

  const message =
    err.response?.data?.error ||
    err.response?.data?.message ||
    err.message ||
    "Failed to create cooperative.";

  setErrorMessage(message);
} finally {
  setTimeout(() => {
    setIsLoading(false);
    setActivePortal("staff")
    setAuthMode("login")
     setBranchFormResponse(false);
     
  },1000)
}

};
  const [cooperatives,setCooperatives] = useState([]);
  const loadCooperatives = async() =>{
    const res = await api.getCooperatives();
    setCooperatives(res.data);
  }

const handleCreate = async (e: React.FormEvent) => {
  e.preventDefault();

  setIsLoading(true);
  setErrorMessage("");
  setBranchFormResponse(false);
  setBranchFormResponseMessage("");

  try {
    // const res = await axios.post(`${apiEndpoint}public/branch`,newBranch);
    const res = await api.CreateBranch(newBranch);

    if (res.success) {
      setBranchFormResponse(true);
      setBranchFormResponseMessage(
        res.message || "Branch created successfully."
      );
    } else {
      setErrorMessage(
        res.data.error ||
        res.message ||
        "Failed to create branch."
      );
    }
    setNewBranch({
          code: "",
          coop_id: "",
          name: "",
          address: "",
          phone: "",
          manager_name: "",
    })
  } catch (err: unknown) {
    setErrorMessage(getErrorMessage(err));

  } finally {
    setIsLoading(false);
    setTimeout(() => {
      setErrorMessage("");
      setBranchFormResponse(false);
      setActivePortal("staff")
      
    }, 3000);
  }
};
const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    return (
      error.response?.data?.error ||
      error.response?.data?.message ||
      error.message
    );
  }

  return error instanceof Error ? error.message : String(error);
};

  const handleStaffLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await api.login({
        username: staffIdentifier.includes("@") ? undefined : staffIdentifier,
        email: staffIdentifier.includes("@") ? staffIdentifier : undefined,
        password: staffPassword,
      });

      if (res.success && res.data?.user && res.data.token) {
        setSuccessMessage(
          `Welcome back, ${res.data.user.name}! Accessing management dashboard...`,
        );
        setTimeout(() => {
          onSuccess({
            type: "staff",
            user: res.data.user,
            token: res.data.token,
          });
        }, 300);
      } else {
        setErrorMessage(
          res.message ||
            "The authentication response did not include a user and access token.",
        );
      }
    } catch (err: any) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };
 const [isConfirmedRegPass, setIsConfirmedRegPass] = useState<boolean | null>(null);

  const handleVerifyRegPassword = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const value = e.target.value;

    setStaffRegPasswordConfirm(value);

    setIsConfirmedRegPass(
      value.length > 0 && value === staffRegPassword
    );
  };
  const handleStaffRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");
     if(staffRegCoopId == '' || staffRegCoopId == null){
         setErrorMessage("Please select Cooperative");
         setIsLoading(false);
         return;
    }
     if(staffRegBranchId == '' || staffRegBranchId == null){
         setErrorMessage("Please select Branch");
         setIsLoading(false);
         return;
    }

    if (
      !staffFullName ||
      !staffRegUsername ||
      !staffRegEmail ||
      !staffRegPassword
    ) {
      setErrorMessage("Please fill in all required fields.");
      setIsLoading(false);
      return;
    }
   
    
    try {
      const res = await api.register({
        full_name: staffFullName,
        username: staffRegUsername,
        email: staffRegEmail,
        password: staffRegPassword,
        role_id: staffRegRoleId,
        branch_id: staffRegBranchId,
        coop_id:staffRegCoopId
      });

      if (res.success && res.data) {
        const user = res.data.user || res.data;
        if (res.data.token && user?.id) {
          setSuccessMessage(
            res.message || "Staff account created successfully. Signing in...",
          );
          setTimeout(() => {
            onSuccess({
              type: "staff",
              user,
              token: res.data.token,
            });
          }, 400);
        } else {
          setSuccessMessage(
            res.message ||
              "Staff account created successfully. Sign in to continue.",
          );
        }
      } else {
        setErrorMessage(res.message || "Registration failed.");
      }
    } catch (err: any) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleMemberLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await api.memberLogin({
        identifier: memberIdentifier,
        password: memberPassword,
      });

      if (res.success && res.data?.member && res.data.token) {
        setSuccessMessage(
          `Welcome back, ${res.data.member.first_name}! Loading your Member Dashboard...`,
        );
        setTimeout(() => {
          onSuccess({
            type: "member",
            member: res.data.member,
            token: res.data.token,
          });
        }, 300);
      } else {
        setErrorMessage(
          res.message ||
            "The authentication response did not include a member and access token.",
        );
      }
    } catch (err: any) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleMemberRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    if (!memFirstName || !memLastName || !memPhone) {
      setErrorMessage("First name, last name, and contact phone are required.");
      setIsLoading(false);
      return;
    }

    try {
      const res = await api.memberRegister({
        first_name: memFirstName,
        middle_name: memMiddleName,
        last_name: memLastName,
        gender: memGender,
        birthdate: memBirthdate,
        phone: memPhone,
        email: memEmail,
        address: memAddress,
        branch_id: memBranchId,
        member_type_id: memTypeId,
        custom_field_values: {
          farm_hectares: Number(memFarmHectares) || 0,
          primary_crop: memPrimaryCrop,
        },
        password: memPassword,
      });

      if (res.success && res.data?.member && res.data.token) {
        setSuccessMessage(
          `Welcome to Mayap Care Cooperative! Your Member No. is ${res.data.member.member_no}. Opening your dashboard...`,
        );
        setTimeout(() => {
          onSuccess({
            type: "member",
            member: res.data.member,
            token: res.data.token,
          });
        }, 500);
      } else {
        setErrorMessage(
          res.message ||
            "The registration response did not include a member and access token.",
        );
      }
    } catch (err: any) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-emerald-500 selection:text-white">
      {/* Top Brand Bar */}
      <header className="w-full border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-950/40 border border-emerald-400/20">
              <Sprout className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-base tracking-tight text-white">
                  Cooperative ERP System
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  v1.0.0
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Integrated Cooperative Management System
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 text-xs text-slate-400">
            <div className="hidden sm:flex items-center space-x-3">
              <span className="flex items-center space-x-1">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>CDA Compliant</span>
              </span>
              <span className="text-slate-600">•</span>
              <span>Tarlac • Urdaneta • San Fernando • Gerona</span>
            </div>
            {onToggleTheme && (
              <button
                type="button"
                id="btn-auth-toggle-theme"
                onClick={onToggleTheme}
                title={theme === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-blue-400" />
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Authentication Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-xl">
          {/* Main Card */}
          <div className="bg-slate-900/95 border border-slate-800 rounded-3xl shadow-2xl shadow-black/80 overflow-hidden backdrop-blur-xl">
           
            {/* Dual Portal Switcher: Staff Management vs Member Portal */}
            <div className="grid grid-cols-1 p-1.5 bg-slate-950 border-b border-slate-800 text-xs font-semibold">
            {/* <div className="grid grid-cols-2 p-1.5 bg-slate-950 border-b border-slate-800 text-xs font-semibold"> */}
              <button
                type="button"
                id="tab-portal-staff"
                onClick={() => {
                  setActivePortal("staff");
                  setErrorMessage("");
                  setSuccessMessage("");
                }}
                className={`py-3 px-4 rounded-2xl flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                  activePortal === "staff"
                    ? "auth-portal-tab-active bg-slate-800 text-emerald-400 shadow-md border border-slate-700/80 font-bold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                }`}
              >
                <Briefcase className="w-4 h-4" />
                <span>Staff & Management</span>
              </button>

              <button
                type="button"
                id="tab-portal-member"
                onClick={() => {
                  setActivePortal("member");
                  setErrorMessage("");
                  setSuccessMessage("");
                }}
                className={`hidden py-3 px-4 rounded-2xl flex items-center justify-center space-x-2 transition-all cursor-pointer ${
                  activePortal === "member"
                    ? "bg-emerald-600 text-white shadow-md shadow-emerald-950/40 border border-emerald-500/40 font-bold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Member Portal</span>
                <span className="ml-1 text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/30 text-emerald-100 border border-emerald-400/30">
                  New
                </span>
              </button>
            </div>

            {/* Portal Header & Sub-Tabs */}
           <div className="px-6 pt-6 pb-4 border-b border-slate-800/60 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-extrabold text-white tracking-tight flex items-center space-x-2">
                  <span>
                    {activePortal === "staff"
                      ? "Staff Core Access"
                      : activePortal === "branch"
                      ? "Branch Portal"
                      : "Cooperative Member Portal"}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activePortal === "staff"
                    ? "Official sign in for loan officers, cashiers, auditors & managers."
                    : activePortal === "branch"
                    ? "Register your cooperative branch office to access the management dashboard."
                    : "View your loans, deposits, share capital, passbook and schedules."}
                </p>
              </div>
              {activePortal !== "branch" && activePortal !== "cooperative" && (
  <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
    <button
      type="button"
      id="auth-mode-login"
      onClick={() => {
        setAuthMode("login");
        setErrorMessage("");
      }}
      className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition ${
        authMode === "login"
          ? "bg-slate-800 text-white shadow"
          : "text-slate-400 hover:text-slate-200"
      }`}
    >
      Sign In
    </button>

    <button
      type="button"
      id="auth-mode-register"
      onClick={() => {
        setAuthMode("register");
        setErrorMessage("");
      }}
      className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition ${
        authMode === "register"
          ? "bg-slate-800 text-white shadow"
          : "text-slate-400 hover:text-slate-200"
      }`}
    >
      Register
    </button>
  </div>
)}
              </div>

            {/* Notifications */}
            {errorMessage && (
              <div className="mx-6 mt-4 p-3 rounded-2xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs flex items-center space-x-2.5 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="mx-6 mt-4 p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-xs flex items-center space-x-2.5 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* FORM BODY */}
            <div className="p-6">
              {branchFormResponse && (
                <div className="mb-5 bg-emerald-950/30 border border-emerald-500/20 rounded-2xl p-3 text-xs text-emerald-200/90 flex items-start space-x-2.5">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-emerald-300">
                        Cooperative Member Self-Service
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {branchFormResponseMessage}
                      </p>
                    </div>
                  </div>
              )}
              {/* ---------------------------------------------------- */}
              {/* BRANCH PORTAL REGISTER */}
          
{activePortal === "cooperative" && (
  <form onSubmit={handleCreateCoop} className="space-y-5">
    <div className="border-b border-slate-700 pb-3 hidden">
      <h3 className="text-sm font-bold text-emerald-400">
        Cooperative Information
      </h3>
      <p className="mt-1 text-xs text-slate-400">
        Enter the cooperative's registration, contact, and financial information.
      </p>
    </div>

    <div className="grid grid-cols-1 gap-4">
      {/* Cooperative Name */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Cooperative Name <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          required
          placeholder="e.g. Mayap Care Agriculture Coop."
          value={newCooperative.name}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              name: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Cooperative Type */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Cooperative Type <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          required
          placeholder="e.g. Agricultural / Multi-Purpose"
          value={newCooperative.coop_type}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              coop_type: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* CDA Registration Number */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          CDA Registration Number
        </label>
        <input
          type="text"
          placeholder="e.g. CDA-REG-CAR-2018-09142"
          value={newCooperative.cda_registration_no}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              cda_registration_no: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Tax Identification Number */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Tax Identification Number (TIN)
        </label>
        <input
          type="text"
          placeholder="e.g. 009-881-209-000"
          value={newCooperative.tax_identification_no}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              tax_identification_no: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Contact Email */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Contact Email
        </label>
        <input
          type="email"
          placeholder="contact@example.coop"
          value={newCooperative.contact_email}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              contact_email: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Contact Number */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Contact Number
        </label>
        <input
          type="tel"
          placeholder="+63 (045) 982-1144"
          value={newCooperative.contact_phone}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              contact_phone: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Office Address */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Office Physical Address
        </label>
        <input
          type="text"
          placeholder="e.g. Barangay Care, Tarlac City, Tarlac"
          value={newCooperative.address}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              address: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
      </div>

      {/* Fiscal Year */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Fiscal Year Start <span className="text-red-400">*</span>
        </label>
        <select
          required
          value={newCooperative.fiscal_year_start}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              fiscal_year_start: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        >
          <option value="01-01">January 1</option>
          <option value="02-01">February 1</option>
          <option value="03-01">March 1</option>
          <option value="04-01">April 1</option>
          <option value="05-01">May 1</option>
          <option value="06-01">June 1</option>
          <option value="07-01">July 1</option>
          <option value="08-01">August 1</option>
          <option value="09-01">September 1</option>
          <option value="10-01">October 1</option>
          <option value="11-01">November 1</option>
          <option value="12-01">December 1</option>
        </select>
      </div>

      {/* Base Currency */}
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Base Currency <span className="text-red-400">*</span>
        </label>
        <select
          required
          value={newCooperative.base_currency}
          onChange={(e) =>
            setNewCooperative({
              ...newCooperative,
              base_currency: e.target.value,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        >
          <option value="PHP">PHP - Philippine Peso (₱)</option>
          <option value="USD">USD - US Dollar ($)</option>
          <option value="EUR">EUR - Euro (€)</option>
        </select>
      </div>
    </div>

    {/* Actions */}
    <div className="flex justify-end gap-2 border-t border-slate-700 pt-4">
      <button
        type="button"
        onClick={() => setActivePortal("staff")}
        className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700"
      >
        Go Back
      </button>

      <button
        type="submit"
        disabled={isLoading}
        className="flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isLoading ? (
          <>
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            Saving...
          </>
        ) : (
          "Save Cooperative"
        )}
      </button>
    </div>
  </form>
)}

              {/* ---------------------------------------------------- */}
              {/* ---------------------------------------------------- */}
              {/* BRANCH PORTAL REGISTER */}
              {/* ---------------------------------------------------- */}
              {activePortal === "branch" && (
                <form
                onSubmit={handleCreate}
                className=" space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                  <h3 className="text-sm font-bold text-emerald-400">
                    New Branch Office
                  </h3>
            
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-300 font-medium">
                      Branch Code (3-4 Letters)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BAG"
                      value={newBranch.code}
                      onChange={(e) =>
                        setNewBranch({
                          ...newBranch,
                          code: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs text-slate-300 font-medium">
                      Branch Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Baguio Highland Branch"
                      value={newBranch.name}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, name: e.target.value })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                 <div className="sm:col-span-3">
                    <label className="text-xs text-slate-300 font-medium">
                      Branch Manager
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Felipe Dizon"
                      value={newBranch.manager_name}
                      onChange={(e) =>
                        setNewBranch({
                          ...newBranch,
                          manager_name: e.target.value,
                        })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs text-slate-300 font-medium">
                      Contact Number
                    </label>
                    <input
                      type="text"
                      placeholder="+63 (074) 442-9981"
                      value={newBranch.phone}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, phone: e.target.value })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <div>
                      <label className="text-xs text-slate-300 font-medium">
                        Coop Assignment
                      </label>
                      <select
                      name="cooperative_name"
                      value={newBranch.coop_id}
                      onChange={(e) =>
                       setNewBranch({ ...newBranch, coop_id: e.target.value })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">Select Branch</option>

                      {cooperatives.map((coop) => (
                        <option key={coop.id} value={coop.id}>
                          {coop.name}
                        </option>
                      ))}
                    </select>
                    </div>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-xs text-slate-300 font-medium">
                      Office Physical Address
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Session Road, Baguio City"
                      value={newBranch.address}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, address: e.target.value })
                      }
                      className="w-full mt-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  
                </div>
                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActivePortal("staff")}
                    className="px-3 py-1.5 bg-slate-700 text-slate-300 rounded text-xs cursor-pointer"
                  >
                    Go Back
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded text-xs cursor-pointer"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ):(
                     <> Save Branch</>
                    )}
                  </button>
                </div>
              </form>
              )}
              {/* ---------------------------------------------------- */}
              {/* STAFF PORTAL LOGIN */}
              {/* ---------------------------------------------------- */}
              {activePortal === "staff" && authMode === "login" && (
                <form onSubmit={handleStaffLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Staff Username or Email
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="staff-login-username"
                        type="text"
                        value={staffIdentifier}
                        onChange={(e) => setStaffIdentifier(e.target.value)}
                        placeholder="e.g. admin or loan_officer"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-300">
                        Password
                      </label>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="staff-login-password"
                        type="password"
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Enter your password"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
                      />
                    </div>
                  </div>

                  <button
                    id="btn-submit-staff-login"
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      <>
                        <span>Enter Staff Core Dashboard</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                  <p className="text-xs text-slate-400">
                    Please Add your Cooperative Branch?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setActivePortal("branch");
                        loadCooperatives();
                      }}
                      className="text-emerald-400 hover:text-emerald-300 focus:outline-none"
                    >
                      Register here {' '}
                    </button>
                    {''} Or Add Cooperative {''}
                    <button
                      type="button"
                      onClick={() => setActivePortal("cooperative")}
                      className="text-emerald-400 hover:text-emerald-300 focus:outline-none"
                    >
                      Register here
                    </button>
                  </p>
                </form>
              )}

              {/* ---------------------------------------------------- */}
              {/* STAFF PORTAL REGISTRATION */}
              {/* ---------------------------------------------------- */}
              {activePortal === "staff" && authMode === "register" && (
                <form onSubmit={handleStaffRegister} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        value={staffFullName}
                        onChange={(e) => setStaffFullName(e.target.value)}
                        placeholder="e.g. Maria Clara Santos"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        value={staffRegUsername}
                        onChange={(e) => setStaffRegUsername(e.target.value)}
                        placeholder="e.g. msantos"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1  gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={staffRegEmail}
                        onChange={(e) => setStaffRegEmail(e.target.value)}
                        placeholder="e.g. msantos@coopflex.ph"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    
                  </div>
                  <div className="password">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        value={staffRegPassword}
                        onChange={(e) => setStaffRegPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div className="confirm-password">                   
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        value={staffRegPasswordConfirm}
                        onChange={handleVerifyRegPassword}
                        placeholder="Minimum 6 characters"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    {isConfirmedRegPass !== null && staffRegPasswordConfirm.length > 0 && (
                      <div
                        className={`my-2 flex items-center gap-2 rounded-lg  px-3 py-2
                          text-[10px] transition-all duration-200
                          ${
                            isConfirmedRegPass
                              ? " text-green-700 hidden"
                              : "text-red-600"
                          }`}
                      >
                        {isConfirmedRegPass ? (
                          <>
                            <CheckCircle2 size={5} className="shrink-0" />
                            <span className="font-medium">Passwords match</span>
                          </>
                        ) : (
                          <>
                            <AlertCircle size={17} className="shrink-0" />
                            <span className="font-medium">Passwords do not match</span>
                          </>
                        )}
                      </div>
                    )} 
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="hidden">
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Assigned Role
                      </label>
                      <select
                        value={staffRegRoleId}
                        onChange={(e) => setStaffRegRoleId(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="role_loan_officer">Loan Officer</option>
                        <option value="role_teller">Cashier / Teller</option>
                        <option value="role_auditor">Internal Auditor</option>
                        <option value="role_general_manager">
                          General Manager
                        </option>
                        <option value="role_admin">System Administrator</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Select Cooperative
                      </label>
                      <select
                      name="branch_id"
                      value={staffRegCoopId}
                      onChange={handleCoopChange}
                      className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">Select Branch</option>

                      {cooperatives.map((coop) => (
                        <option key={coop.id} value={coop.id}>
                          {coop.name}
                        </option>
                      ))}
                    </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Branch Assignment
                      </label>
                      <select
                      name="branch_id"
                      value={staffRegBranchId}
                      onChange={(e) =>
                        setStaffBranchId(e.target.value)
                      }
                      className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">Select Branch</option>

                      {filteredBranches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                    </div>
                  </div>
                      
                  <button
                    type="submit"
                    disabled={isLoading || isConfirmedRegPass !== true}
                
                    className="w-full mt-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      <>
                        <span>Create Staff Account</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* ---------------------------------------------------- */}
              {/* MEMBER PORTAL LOGIN */}
              {/* ---------------------------------------------------- */}
              {activePortal === "member" && authMode === "login" && (
                <form onSubmit={handleMemberLogin} className="space-y-4">
                  <div className="bg-emerald-950/30 border border-emerald-500/20 rounded-2xl p-3 text-xs text-emerald-200/90 flex items-start space-x-2.5">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-emerald-300">
                        Cooperative Member Self-Service
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Access your loan amortization schedules, savings ledger,
                        capital build-up (CBU), and official receipts anytime.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Member Number, Phone, or Email
                    </label>
                    <div className="relative">
                      <FileCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="member-login-identifier"
                        type="text"
                        value={memberIdentifier}
                        onChange={(e) => setMemberIdentifier(e.target.value)}
                        placeholder="e.g. MEM-2026-0001 or juan.delacruz@tar-agri.ph"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-300">
                        Password or PIN
                      </label>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="member-login-password"
                        type="password"
                        value={memberPassword}
                        onChange={(e) => setMemberPassword(e.target.value)}
                        placeholder="Enter member password or PIN"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
                      />
                    </div>
                  </div>

                  <button
                    id="btn-submit-member-login"
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      <>
                        <span>Sign In to Member Dashboard</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* ---------------------------------------------------- */}
              {/* MEMBER PORTAL REGISTRATION */}
              {/* ---------------------------------------------------- */}
              {activePortal === "member" && authMode === "register" && (
                <form onSubmit={handleMemberRegister} className="space-y-3.5">
                  <div className="p-2.5 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-emerald-200">
                    <p className="font-semibold text-emerald-300">
                      New Member Online Application
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Instantly generates your cooperative Member Number and
                      provisions your CBU and Savings passbook.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        First Name *
                      </label>
                      <input
                        type="text"
                        value={memFirstName}
                        onChange={(e) => setMemFirstName(e.target.value)}
                        placeholder="First Name"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Middle Name
                      </label>
                      <input
                        type="text"
                        value={memMiddleName}
                        onChange={(e) => setMemMiddleName(e.target.value)}
                        placeholder="Middle Name"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Last Name *
                      </label>
                      <input
                        type="text"
                        value={memLastName}
                        onChange={(e) => setMemLastName(e.target.value)}
                        placeholder="Last Name"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Mobile / Phone *
                      </label>
                      <input
                        type="text"
                        value={memPhone}
                        onChange={(e) => setMemPhone(e.target.value)}
                        placeholder="+63 9XX XXX XXXX"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div >
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={memEmail}
                        onChange={(e) => setMemEmail(e.target.value)}
                        placeholder="Optional"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Branch
                      </label>
                      <div className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-300">
                        Tarlac Main Branch
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Membership Type
                      </label>
                      <select
                        value={memTypeId}
                        onChange={(e) => setMemTypeId(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="mt_regular">
                          Regular Agricultural Member
                        </option>
                        <option value="mt_associate">
                          Associate Micro-Entrepreneur
                        </option>
                        <option value="mt_lab">
                          Laboratory / Youth Member
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Farm Land (Hectares)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={memFarmHectares}
                        onChange={(e) => setMemFarmHectares(e.target.value)}
                        placeholder="e.g. 2.5"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Primary Crops / Business
                      </label>
                      <input
                        type="text"
                        value={memPrimaryCrop}
                        onChange={(e) => setMemPrimaryCrop(e.target.value)}
                        placeholder="e.g. Palay / Corn / Vegetables"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Residential Address
                      </label>
                      <input
                        type="text"
                        value={memAddress}
                        onChange={(e) => setMemAddress(e.target.value)}
                        placeholder="Barangay, Municipality, Province"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Password for Online Portal
                      </label>
                      <input
                        type="password"
                        value={memPassword}
                        onChange={(e) => setMemPassword(e.target.value)}
                        placeholder="Create a password"
                        required
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full mt-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      <>
                        <span>Submit Registration & Enter Dashboard</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Footer note */}
          <div className="text-center mt-6 text-xs text-slate-500">
            Cooperative ERP System - web application Core System • CDA Compliant •
            Automated Ledger Engine
          </div>
        </div>
      </main>
    </div>
  );
};
