import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register, loginWithGoogle } from '../services/authService';
import { GoogleLogin } from '@react-oauth/google';

const passwordPattern = /^(?=.*[A-Z])(?=.*[0-9]).{8,}$/u;
const passwordRequirement = 'Mật khẩu phải có tối thiểu 8 ký tự, phải có ít nhất một chữ viết hoa và một số';

const RegisterPage: React.FC = () => {
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [passwordInvalid, setPasswordInvalid] = useState(false);
	const [confirmPassword, setConfirmPassword] = useState('');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const navigate = useNavigate();

	const handleLoginSuccess = (response: any) => {
		localStorage.setItem('token', response.accessToken);
		localStorage.setItem('role', response.role);
		
		switch (response.role) {
			case 'ADMIN': navigate('/dashboard'); break;
			case 'DOCTOR': navigate('/doctor/schedule'); break;
			case 'PATIENT': navigate('/patient/medical-records'); break;
			case 'RECEPTIONIST': navigate('/patients'); break;
			case 'TECHNICIAN': navigate('/lab-tests'); break;
			case 'PHARMACIST': navigate('/pharmacy-inventory'); break;
			case 'ACCOUNTANT': navigate('/billing'); break;
			default: navigate('/dashboard');
		}
	};

	const handleGoogleSuccess = async (credentialResponse: any) => {
		setLoading(true);
		setError(null);
		try {
			const response = await loginWithGoogle(credentialResponse.credential);
			handleLoginSuccess(response);
		} catch (err: any) {
			setError(err.response?.data?.message || 'Đăng nhập bằng Google thất bại.');
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		// Thêm class account-page vào body
		document.body.classList.add('account-page');

		const cssFiles = [
			'/assets/css/bootstrap.min.css',
			'/assets/plugins/fontawesome/css/fontawesome.min.css',
			'/assets/plugins/fontawesome/css/all.min.css',
			'/assets/css/iconsax.css',
			'/assets/css/feather.css',
			'/assets/plugins/fancybox/jquery.fancybox.min.css',
			'/assets/css/style.min.css'
		];
		const jsFiles = [
			'/assets/js/jquery-3.7.1.min.js',
			'/assets/js/bootstrap.bundle.min.js',
			'/assets/plugins/fancybox/jquery.fancybox.min.js',
			'/assets/js/script.min.js'
		];

		const injectedLinks: HTMLLinkElement[] = [];
		const injectedScripts: HTMLScriptElement[] = [];

		cssFiles.forEach(href => {
			const link = document.createElement('link');
			link.rel = 'stylesheet'; link.href = href;
			document.head.appendChild(link);
			injectedLinks.push(link);
		});

		const loadScripts = async () => {
			for (const src of jsFiles) {
				await new Promise((resolve) => {
					const script = document.createElement('script');
					script.src = src; script.async = false;
					script.onload = resolve;
					document.body.appendChild(script);
					injectedScripts.push(script);
				});
			}
		};
		loadScripts();

		return () => {
			// Cleanup
			document.body.classList.remove('account-page');
			injectedLinks.forEach(l => l.parentNode?.removeChild(l));
			injectedScripts.forEach(s => s.parentNode?.removeChild(s));
		};
	}, []);

	const handleRegister = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		setSuccess(null);
		if (!passwordPattern.test(password)) {
			setPasswordInvalid(true);
			return;
		}
		if (password !== confirmPassword) {
			setError('Mật khẩu xác nhận không khớp.');
			return;
		}
		setLoading(true);
		try {
			await register({ email, password });
			setSuccess('Đăng ký thành công! Vui lòng kiểm tra email để xác thực tài khoản.');
			setTimeout(() => navigate('/login', { state: { registeredEmail: email } }), 3000);
		} catch (err: any) {
			const data = err.response?.data;
			if (data?.password) {
				setPasswordInvalid(true);
			} else {
				setError(data?.email || data?.message || 'Đăng ký thất bại. Vui lòng thử lại sau.');
			}
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="main-wrapper">
			{/* Header */}
			<header className="header header-default">
				<div className="container">
					<nav className="navbar navbar-expand-lg header-nav">
						<div className="navbar-header">
							<Link id="mobile_btn" to="#">
								<i className="fa-solid fa-bars"></i>
							</Link>
							<Link to="/" className="navbar-brand logo">
								<img src="/assets/img/logo.svg" className="img-fluid" alt="Logo" />
							</Link>
						</div>
						{/* Removed header-menu to move Trang chủ to the right */}
						<ul className="nav header-navbar-rht">
							<li>
								<Link to="/" className="btn btn-md btn-outline-primary shadow-sm" style={{ borderRadius: '10px', fontWeight: '600' }}>
									<i className="isax isax-home me-2"></i>Trang chủ
								</Link>
							</li>
							<li>
								<Link to="/login" className="btn btn-md btn-primary-gradient">
									<i className="isax isax-lock-1 me-2"></i><span>Đăng nhập</span> 
								</Link>
							</li>
						</ul>
					</nav>
				</div>
			</header>
			
			<div className="content">
				<div className="container-fluid">
					<div className="row">
						<div className="col-md-8 offset-md-2">
							<div className="account-content">
								<div className="row align-items-center justify-content-center">
									<div className="col-md-7 col-lg-6 login-left">
										<img src="/assets/img/login-banner.png" className="img-fluid" alt="Register" />	
									</div>
									<div className="col-md-12 col-lg-6 login-right">
										<div className="login-header">
											<h3>Đăng ký tài khoản <span>Bệnh nhân</span></h3>
										</div>
										{error && <div className="alert alert-danger">{error}</div>}
										{success && <div className="alert alert-success">{success}</div>}
										<form onSubmit={handleRegister}>
											<div className="mb-3">
												<label className="form-label">Email</label>
												<input 
													type="email" 
													className="form-control" 
													value={email}
													onChange={(e) => setEmail(e.target.value)}
													required
													placeholder="example@gmail.com"
												/>
											</div>
											<div className="mb-3">
												<label className="form-label" htmlFor="register-password">Mật khẩu</label>
												<div className="pass-group">
													<input 
														type="password" 
														id="register-password"
														className={`form-control pass-input${passwordInvalid ? ' is-invalid' : ''}`}
														aria-describedby="password-requirement"
														aria-invalid={passwordInvalid}
														value={password}
														onChange={(e) => {
															setPassword(e.target.value);
															setPasswordInvalid(!passwordPattern.test(e.target.value));
														}}
														onInvalid={(e) => {
															e.preventDefault();
															setPasswordInvalid(true);
														}}
														required
													/>
												</div>
												<div id="password-requirement" className={passwordInvalid ? 'form-text text-danger' : 'form-text'}>
													{passwordRequirement}
												</div>
											</div>
											<div className="mb-3">
												<label className="form-label">Xác nhận mật khẩu</label>
												<div className="pass-group">
													<input 
														type="password" 
														className="form-control pass-input"
														value={confirmPassword}
														onChange={(e) => setConfirmPassword(e.target.value)}
														required
													/>
												</div>
											</div>
											<div className="mb-3">
												<button className="btn btn-primary-gradient w-100" type="submit" disabled={loading}>
													{loading ? 'Đang xử lý...' : 'Đăng ký'}
												</button>
											</div>
											{(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim() && (
												<>
													<div className="login-or">
														<span className="or-line"></span>
														<span className="span-or">hoặc</span>
													</div>
													<div className="social-login-btn d-flex justify-content-center">
														<GoogleLogin
															onSuccess={handleGoogleSuccess}
															onError={() => setError('Đăng nhập bằng Google thất bại.')}
															useOneTap
															theme="filled_blue"
															shape="rectangular"
															width="100%"
															text="signin_with"
														/>
													</div>
												</>
											)}
											<div className="account-signup">
												<p>Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
											</div>
										</form>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>		

			<footer className="footer inner-footer">
				<div className="footer-top">
					<div className="container">
						<div className="row">
							<div className="col-lg-3 col-md-6">
								<div className="footer-widget footer-about">
									<div className="footer-logo">
										<Link to="/">
											<img src="/assets/img/logo.svg" alt="logo" />
										</Link>
									</div>
									<div className="footer-about-content">
										<p>The Clinical Curator - Hệ thống quản lý y tế thông minh, kết nối bác sĩ và bệnh nhân một cách hiệu quả nhất.</p>
									</div>
								</div>
							</div>
							<div className="col-lg-3 col-md-6">
								<div className="footer-widget footer-menu">
									<h2 className="footer-title">Dành cho Bệnh nhân</h2>
									<ul>
										<li><Link to="/search">Tìm kiếm Bác sĩ</Link></li>
										<li><Link to="/login">Đăng nhập</Link></li>
										<li><Link to="/register">Đăng ký</Link></li>
									</ul>
								</div>
							</div>
							<div className="col-lg-3 col-md-6">
								<div className="footer-widget footer-menu">
									<h2 className="footer-title">Dành cho Bác sĩ</h2>
									<ul>
										<li><Link to="/appointments">Lịch hẹn</Link></li>
										<li><Link to="/chat">Trò chuyện</Link></li>
										<li><Link to="/login">Cổng thông tin</Link></li>
									</ul>
								</div>
							</div>
							<div className="col-lg-3 col-md-6">
								<div className="footer-widget footer-contact">
									<h2 className="footer-title">Liên hệ</h2>
									<div className="footer-contact-info">
										<div className="footer-address">
											<p><i className="fas fa-map-marker-alt"></i> 123 Đường y học, TP. Hồ Chí Minh</p>
										</div>
										<p><i className="fas fa-phone-alt"></i> +1 315 369 5943</p>
										<p className="mb-0"><i className="fas fa-envelope"></i> curator@example.com</p>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
				<div className="footer-bottom">
					<div className="container">
						<div className="copyright">
							<div className="row">
								<div className="col-md-6 col-lg-6">
									<div className="copyright-text">
										<p className="mb-0">Bản quyền &copy; 2026 The Clinical Curator. Bảo lưu mọi quyền.</p>
									</div>
								</div>
								<div className="col-md-6 col-lg-6">
									<div className="copyright-menu">
										<ul className="policy-menu">
											<li><Link to="#">Pháp lý</Link></li>
											<li><Link to="#">Bảo mật</Link></li>
										</ul>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</footer>
		</div>
	);
};

export default RegisterPage;
