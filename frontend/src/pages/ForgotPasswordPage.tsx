import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../services/authService';

const ForgotPasswordPage: React.FC = () => {
	const [email, setEmail] = useState('');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);

	useEffect(() => {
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
			document.body.classList.remove('account-page');
			injectedLinks.forEach(l => l.parentNode?.removeChild(l));
			injectedScripts.forEach(s => s.parentNode?.removeChild(s));
		};
	}, []);

	const handleForgotPassword = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true);
		setError(null);
		setSuccess(null);
		try {
			await forgotPassword({ email });
			setSuccess('Yêu cầu thành công! Vui lòng kiểm tra email của bạn để lấy liên kết đặt lại mật khẩu.');
			setEmail('');
		} catch (err: any) {
			setError(err.response?.data?.message || 'Không thể gửi yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau.');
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
										<img src="/assets/img/login-banner.png" className="img-fluid" alt="Forgot Password" />	
									</div>
									<div className="col-md-12 col-lg-6 login-right">
										<div className="login-header">
											<h3>Quên mật khẩu?</h3>
											<p className="text-muted">Nhập email đã đăng ký của bạn. Chúng tôi sẽ gửi liên kết để bạn đặt lại mật khẩu mới.</p>
										</div>
										{error && <div className="alert alert-danger">{error}</div>}
										{success && <div className="alert alert-success">{success}</div>}
										<form onSubmit={handleForgotPassword}>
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
												<button className="btn btn-primary-gradient w-100" type="submit" disabled={loading}>
													{loading ? 'Đang xử lý...' : 'Gửi liên kết đặt lại mật khẩu'}
												</button>
											</div>
											<div className="account-signup">
												<p>Nhớ ra mật khẩu? <Link to="/login">Đăng nhập</Link></p>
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

export default ForgotPasswordPage;
