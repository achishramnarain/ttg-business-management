
insert into products (code, name, description, monthly_price) values
 ('FIBRE','Fibre','Dedicated business fibre connectivity',1500.00),
 ('LTE','LTE','Mobile broadband / failover connectivity',800.00),
 ('VOIP','VoIP','Cloud voice lines and numbers',450.00),
 ('HPBX','Hosted PBX','Hosted business telephone system',900.00),
 ('PRINTERS','Printers','Managed printers and copiers',650.00),
 ('CCTV','CCTV','Camera surveillance installation and monitoring',1100.00)
on conflict (code) do nothing;

insert into checklist_templates (product_id, label, sort_order, requires_value)
select p.id, c.label, c.ord, c.rv from products p join (values
 ('FIBRE','Fibre connection completed',1,false),('FIBRE','ONT serial number recorded',2,true),('FIBRE','Wi-Fi tested',3,false),
 ('LTE','LTE router installed',1,false),('LTE','Signal strength tested',2,true),
 ('VOIP','Telephone extension configured',1,false),('VOIP','Telephone tested',2,false),('VOIP','Incoming calls tested',3,false),
 ('HPBX','Handsets provisioned',1,false),('HPBX','Call routing tested',2,false),
 ('PRINTERS','Printer installed',1,false),('PRINTERS','Network connection tested',2,false),
 ('CCTV','Cameras installed',1,false),('CCTV','Camera functionality tested',2,false)
) as c(code,label,ord,rv) on c.code = p.code
where not exists (select 1 from checklist_templates);
