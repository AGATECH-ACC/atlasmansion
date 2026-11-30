-- The live paired uploader is now the only public FeedMe import endpoint.
drop function atlas.import_feedme_report(text,text,text,text,jsonb);
notify pgrst,'reload schema';
